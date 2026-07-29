import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  CUSTOMER_CONTACT_SELECT,
  POS_ORDER_WORKBENCH_SELECT,
} from "@/modules/pos/repository/pos.selectors.js";
import {
  decimalToNumber,
  decodePosOrderNote,
  encodePosOrderNote,
  normalizePosOrder,
} from "@/modules/pos/repository/pos.normalizers.js";
import {
  notifyRole,
} from "@/shared/notifications/operational-notification.repository.js";
import {
  releasePosInventory,
  reservePosInventory,
} from "@/modules/inventory/repository/inventory-reservation.repository.js";

async function listPosOrders({ branchIds, status }) {
  const orders = await prisma.posOrder.findMany({
    where: {
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      customerId: true,
      totalAmount: true,
      paymentMethod: true,
      status: true,
      note: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      customer: { select: CUSTOMER_CONTACT_SELECT },
      staff: { select: { id: true, fullName: true } },
      items: {
        select: {
          id: true,
          productId: true,
          quantity: true,
          price: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              thumbnail: true,
              images: {
                where: { deletedAt: null },
                select: { imageUrl: true },
                orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
                take: 5,
              },
            },
          },
        },
      },
      payments: {
        select: {
          id: true,
          method: true,
          amount: true,
          status: true,
          transactionCode: true,
          paidAt: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  return orders.map(normalizePosOrder);
}

async function getPosOrder({ id, branchIds }) {
  const order = await prisma.posOrder.findFirst({
    where: {
      id: Number(id),
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
    },
    select: POS_ORDER_WORKBENCH_SELECT,
  });
  return normalizePosOrder(order);
}

async function createPosSale({ branchId, staffId, customerId, paymentMethod, note, items, markAsPaid = true, discountCode, discountType, discountValue }) {
  return prisma.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: { id: { in: items.map((item) => Number(item.productId)) } },
      select: { id: true, pricePos: true, warrantyMonths: true },
    });
    const productById = new Map(products.map((product) => [product.id, product]));
    const orderItems = items.map((item) => ({
      productId: Number(item.productId),
      quantity: Number(item.quantity),
      price: Number(item.price ?? decimalToNumber(productById.get(Number(item.productId))?.pricePos) ?? 0),
      warrantyMonthsAtPurchase: Number(productById.get(Number(item.productId))?.warrantyMonths ?? 24),
    }));
    if (markAsPaid) {
      await reservePosInventory(tx, { branchId, items: orderItems });
    }
    const subtotal = orderItems.reduce((sum, item) => sum + item.quantity * item.price, 0);
    const normalizedDiscountValue = Number(discountValue || 0);
    const discountAmount = discountType === "PERCENT"
      ? Math.min(subtotal, subtotal * normalizedDiscountValue / 100)
      : Math.min(subtotal, normalizedDiscountValue);
    const totalAmount = Math.max(0, subtotal - discountAmount);

    const order = await tx.posOrder.create({
      data: {
        branchId: Number(branchId),
        staffId: Number(staffId),
        customerId: customerId ? Number(customerId) : null,
        paymentMethod,
        status: markAsPaid ? "PAID" : "PENDING_PAYMENT",
        totalAmount,
        note: encodePosOrderNote(note, {
          subtotal,
          discountCode,
          discountType,
          discountValue: normalizedDiscountValue || undefined,
          discountAmount,
        }),
        items: { create: orderItems },
        payments: {
          create: {
            method: paymentMethod,
            amount: totalAmount,
            status: markAsPaid ? "SUCCEEDED" : "PENDING",
            paidAt: markAsPaid ? new Date() : null,
          },
        },
      },
      include: { items: true },
    });

    await notifyRole(tx, {
      roleName: ROLES.WAREHOUSE_STAFF,
      branchId: Number(branchId),
      title: `POS cần lấy hàng #${order.id}`,
      message: `POS staff đã bán trực tiếp đơn #${order.id}. Warehouse cần xác nhận xuất hàng tại chi nhánh.`,
      actionUrl: "/staff/warehouse-staff?section=outboundQueue&queue=orders",
    });

    const created = await tx.posOrder.findUnique({
      where: { id: order.id },
      select: POS_ORDER_WORKBENCH_SELECT,
    });

    return normalizePosOrder(created);
  });
}

async function updatePosOrderStatus(id, { status }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        branchId: true,
        totalAmount: true,
        status: true,
        items: { select: { productId: true, quantity: true } },
      },
    });

    if (!current) return null;

    if (current.status === status) {
      const unchanged = await tx.posOrder.findUnique({
        where: { id: Number(id) },
        select: POS_ORDER_WORKBENCH_SELECT,
      });
      return normalizePosOrder(unchanged);
    }

    if (status === "PAID") {
      if (current.status !== "PENDING_PAYMENT") {
        throw { status: 400, message: "Only pending POS orders can be paid", code: "INVALID_WORKFLOW_TRANSITION" };
      }
      await reservePosInventory(tx, { branchId: current.branchId, items: current.items });
      await tx.payment.updateMany({
        where: { posOrderId: Number(id) },
        data: { status: "SUCCEEDED", paidAt: new Date() },
      });
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.branchId,
        title: `POS can lay hang #${current.id}`,
        message: `Don POS #${current.id} da duoc thanh toan. Warehouse co the xu ly xuat hang.`,
        actionUrl: "/staff/warehouse-staff?section=outboundQueue&queue=orders",
      });
    }

    const claimed = await tx.posOrder.updateMany({
      where: { id: Number(id), status: current.status },
      data: { status },
    });
    if (claimed.count !== 1) {
      throw { status: 409, message: "POS order was already processed", code: "POS_ORDER_ALREADY_PROCESSED" };
    }

    const updated = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      select: POS_ORDER_WORKBENCH_SELECT,
    });

    return normalizePosOrder(updated);
  });
}

async function cancelPosOrder(id, { reason, actorId, branchIds }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        branchId: true,
        staffId: true,
        status: true,
        note: true,
        items: { select: { productId: true, quantity: true } },
      },
    });
    if (!current) return null;

    if (branchIds !== null && !branchIds.includes(Number(current.branchId))) {
      throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };
    }

    if (current.status === "CANCELLED") {
      const unchanged = await tx.posOrder.findUnique({ where: { id: current.id }, select: POS_ORDER_WORKBENCH_SELECT });
      return normalizePosOrder(unchanged);
    }
    if (!["DRAFT", "PENDING_PAYMENT", "PAID"].includes(current.status)) {
      throw { status: 400, message: "Completed POS orders cannot be cancelled", code: "INVALID_WORKFLOW_TRANSITION" };
    }

    const claimed = await tx.posOrder.updateMany({
      where: { id: current.id, status: current.status },
      data: { status: "CANCELLED" },
    });
    if (claimed.count !== 1) {
      throw { status: 409, message: "POS order was already processed", code: "POS_ORDER_ALREADY_PROCESSED" };
    }

    if (current.status === "PAID") {
      await releasePosInventory(tx, { branchId: current.branchId, items: current.items });
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.branchId,
        title: `Đơn POS #${current.id} đã hủy`,
        message: `Reservation của đơn POS #${current.id} đã được giải phóng; không xuất kho cho đơn này.`,
      });
    }

    const { note, meta } = decodePosOrderNote(current.note);
    await tx.payment.updateMany({
      where: { posOrderId: Number(id) },
      data: { status: "CANCELLED" },
    });

    const updated = await tx.posOrder.update({
      where: { id: Number(id) },
      data: {
        note: encodePosOrderNote(`${note || ""}${note ? "\n" : ""}Cancel reason: ${reason || "Cancelled"}`, meta),
      },
      select: POS_ORDER_WORKBENCH_SELECT,
    });

    if (actorId) {
      await tx.auditLog.create({
        data: {
          userId: Number(actorId),
          module: "workbench",
          action: "pos-order.cancel",
          description: `Cancelled POS order #${current.id}`,
          oldValue: { status: current.status },
          newValue: { status: "CANCELLED", reason: reason || null },
        },
      });
    }

    return normalizePosOrder(updated);
  });
}

export {
  cancelPosOrder,
  createPosSale,
  getPosOrder,
  listPosOrders,
  updatePosOrderStatus,
};
