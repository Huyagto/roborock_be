import prisma from "@/config/prisma.js";
import { buildDeviceCode } from "@/shared/domain/device-code.js";
import { ROLES } from "@/shared/constants/roles.js";
import { normalizeOrderCustomer } from "@/modules/customer-care/repository/customer-care.normalizers.js";
import {
  CUSTOMER_CONTACT_SELECT,
} from "@/modules/customer-care/repository/customer-care.selectors.js";
import {
  POS_ORDER_WORKBENCH_SELECT as POS_ORDER_PICK_REQUEST_SELECT,
} from "@/modules/pos/repository/pos.selectors.js";
import {
  decodePosOrderNote,
  encodePosOrderNote,
  normalizePosOrder,
} from "@/modules/pos/repository/pos.normalizers.js";
import {
  applyBranchInventoryConsumption,
  consumePosInventory,
  planBranchInventoryConsumption,
  releasePosInventory,
} from "@/modules/inventory/repository/inventory-reservation.repository.js";
import {
  notifyRole,
  notifyUsers,
} from "@/shared/notifications/operational-notification.repository.js";
import {
  assignSelectedSerials,
  settleOrderAllocations,
} from "@/modules/inventory/repository/inventory-order-allocation.repository.js";

async function attachSuggestedSerials(orders, orderType) {
  return orders.map((order) => ({
    ...order,
    items: (order.items || []).map((item) => ({
      ...item,
      deviceSerialNumbers: Array.from(
        { length: Number(item.quantity || 0) },
        (_, unitIndex) => buildDeviceCode(orderType, item.id, unitIndex),
      ),
    })),
  }));
}

async function listWarehousePickRequests({ branchIds }) {
  const posWhere = {
    status: "PAID",
    ...(branchIds ? { branchId: { in: branchIds } } : {}),
  };
  const onlineWhere = {
    status: "PREPARING",
    ...(branchIds ? { branchId: { in: branchIds } } : {}),
  };

  const [posOrders, onlineOrders] = await Promise.all([
    prisma.posOrder.findMany({
      where: posWhere,
      select: POS_ORDER_PICK_REQUEST_SELECT,
      orderBy: { createdAt: "asc" },
      take: 80,
    }),
    prisma.order.findMany({
      where: onlineWhere,
      select: completeOnlinePickOrderSelect,
      orderBy: { createdAt: "asc" },
      take: 80,
    }),
  ]);

  const posWithSerials = await attachSuggestedSerials(posOrders, "POS");
  const onlineWithSerials = await attachSuggestedSerials(onlineOrders, "ONLINE");
  return [
    ...posWithSerials.map((order) => ({ type: "pos", ...normalizePosOrder(order) })),
    ...onlineWithSerials.map((order) => ({ type: "online", ...normalizeOrderCustomer(order) })),
  ];
}

async function completePosPickRequest(id, { actorId, branchIds, evidenceUrl, items: selectedItems }) {
  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      include: { branch: true, items: true, staff: true },
    });
    if (!order) return null;
    if (branchIds !== null && !branchIds.includes(Number(order.branchId))) {
      return null;
    }
    if (order.status === "COMPLETED") {
      return {
        updated: await tx.posOrder.findUnique({
          where: { id: Number(id) },
          select: POS_ORDER_PICK_REQUEST_SELECT,
        }),
        notifyStaffId: null,
        branchName: order.branch?.name || "chi nh?nh",
        orderId: order.id,
      };
    }
    if (order.status !== "PAID") {
      throw {
        status: 400,
        message: "Warehouse can only dispatch paid POS orders",
        code: "INVALID_WORKFLOW_TRANSITION",
      };
    }

    const claimed = await tx.posOrder.updateMany({
      where: { id: order.id, status: "PAID" },
      data: { status: "COMPLETED", outboundEvidenceUrl: evidenceUrl },
    });
    if (claimed.count !== 1) {
      const latest = await tx.posOrder.findUnique({ where: { id: order.id }, select: { status: true } });
      if (latest?.status === "COMPLETED") {
        return {
          updated: await tx.posOrder.findUnique({ where: { id: order.id }, select: POS_ORDER_PICK_REQUEST_SELECT }),
          notifyStaffId: null,
          branchName: order.branch?.name || "chi nhánh",
          orderId: order.id,
        };
      }
      throw { status: 409, message: "POS order was already processed", code: "POS_ORDER_ALREADY_PROCESSED" };
    }

    const consumptionPlan = await consumePosInventory(tx, {
      branchId: order.branchId,
      items: order.items,
    });
    await tx.inventoryTransaction.createMany({
      data: consumptionPlan.map((entry) => ({
        warehouseId: Number(entry.warehouseId),
        productId: Number(entry.productId),
        type: "POS_SALE",
        quantity: Number(entry.quantity),
        posOrderId: order.id,
        createdBy: Number(actorId),
      })),
    });
    await assignSelectedSerials(tx, { branchId: order.branchId, items: order.items, orderType: "POS", selectedItems });

    const updated = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      select: POS_ORDER_PICK_REQUEST_SELECT,
    });

    await tx.auditLog.create({
      data: {
        userId: Number(actorId),
        module: "workbench",
        action: "pos-order.dispatch",
        description: `Dispatched POS order #${order.id}`,
        oldValue: { status: "PAID" },
        newValue: {
          status: "COMPLETED",
          outboundEvidenceUrl: evidenceUrl,
          deviceSerials: selectedItems,
        },
      },
    });

    await notifyUsers(tx, [{ id: order.staffId }], {
      title: `Đơn POS #${order.id} đã xuất kho`,
      message: `Warehouse đã xác nhận xuất hàng cho đơn POS tại ${order.branch?.name || "chi nhánh"}. POS có thể bàn giao cho khách.`,
    });

    return {
      updated,
      notifyStaffId: null,
      branchName: order.branch?.name || "chi nh?nh",
      orderId: order.id,
    };
  }, { timeout: 60000, maxWait: 10000 });

  if (!result) return null;

  return result.updated;
}

const completeOnlinePickOrderSelect = {
  id: true,
  code: true,
  status: true,
  outboundEvidenceUrl: true,
  paymentMethod: true,
  totalAmount: true,
  shippingFee: true,
  depositAmount: true,
  codAmountDue: true,
  depositStatus: true,
  codDepositProvider: true,
  shippingProvider: true,
  shippingOrderCode: true,
  trackingUrl: true,
  shippingAddress: true,
  trackingNumber: true,
  note: true,
  confirmedAt: true,
  packedAt: true,
  shippedAt: true,
  deliveredAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  branchId: true,
  customerId: true,
  branch: { select: { id: true, name: true } },
  customer: { select: CUSTOMER_CONTACT_SELECT },
  assignedStaff: { select: { id: true, fullName: true } },
  items: { select: { id: true, productId: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
  payments: { select: { id: true, method: true, amount: true, status: true, purpose: true, paidAt: true } },
  statusHistories: {
    select: {
      id: true,
      oldStatus: true,
      newStatus: true,
      changedAt: true,
      changer: { select: { id: true, fullName: true } },
    },
    orderBy: { changedAt: "desc" },
    take: 12,
  },
};

async function completeOnlinePickRequest(id, { actorId, evidenceUrl, items: selectedItems }) {
  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: Number(id) },
      select: completeOnlinePickOrderSelect,
    });
    if (!order) return null;
    if (order.status === "SHIPPING") return normalizeOrderCustomer(order);
    if (order.status !== "PREPARING") {
      throw { status: 400, message: "Warehouse ch? ???c x? l? ??n PREPARING", code: "INVALID_WORKFLOW_TRANSITION" };
    }

    const consumptionPlan = await planBranchInventoryConsumption(tx, {
      branchId: order.branchId,
      items: order.items,
    });
    await applyBranchInventoryConsumption(tx, {
      plan: consumptionPlan,
      type: "ONLINE_SALE",
      actorId,
      onlineOrderId: order.id,
    });
    await settleOrderAllocations(tx, order.id, "CONSUME", "Warehouse picked online order");
    await assignSelectedSerials(tx, { branchId: order.branchId, items: order.items, orderType: "ONLINE", selectedItems });

    const shippingOrderCode = `GHN-MOCK-${order.id}-${Date.now()}`;
    const trackingUrl = `/shipper?code=${encodeURIComponent(shippingOrderCode)}`;
    const shippedAt = new Date();

    await tx.orderStatusHistory.create({
      data: {
        orderId: Number(id),
        oldStatus: order.status,
        newStatus: "SHIPPING",
        changedBy: Number(actorId),
      },
    });

    const updated = await tx.order.update({
      where: { id: Number(id) },
      data: {
        status: "SHIPPING",
        packedAt: shippedAt,
        shippedAt,
        assignedStaffId: Number(actorId),
        shippingProvider: "MOCK_GHN",
        shippingOrderCode,
        trackingUrl,
        trackingNumber: shippingOrderCode,
        outboundEvidenceUrl: evidenceUrl,
      },
      select: completeOnlinePickOrderSelect,
    });

    await tx.auditLog.create({
      data: {
        userId: Number(actorId),
        module: "workbench",
        action: "online-order.dispatch",
        description: `Dispatched online order #${order.id}`,
        oldValue: { status: order.status },
        newValue: { status: "SHIPPING", outboundEvidenceUrl: evidenceUrl, deviceSerials: selectedItems },
      },
    });

    return {
      updated,
      branchId: order.branchId,
      branchName: order.branch?.name || "chi nh?nh",
      customerId: order.customerId,
      orderId: order.id,
    };
  }, { timeout: 60000, maxWait: 10000 });

  if (!result) return null;

  await notifyRole(prisma, {
    roleName: ROLES.CUSTOMER_SERVICE_STAFF,
    branchId: result.branchId,
    title: `??n online #${result.orderId} ?ang giao`,
    message: `Warehouse ?? xu?t h?ng t?i ${result.branchName} v? b?n giao cho shipper mock.`,
    entityType: "ORDER",
    entityId: result.orderId,
    actionUrl: "/staff/service-staff?section=onlineOrders",
  });

  await notifyUsers(prisma, [{ id: result.customerId }], {
    title: `??n h?ng #${result.orderId} ?ang ???c giao`,
    message: "??n h?ng ?ang ???c giao.",
  });

  return normalizeOrderCustomer(result.updated);
}

async function rejectWarehousePickRequest(type, id, { actorId, branchIds, reason }) {
  return prisma.$transaction(async (tx) => {
    if (type === "pos") {
      const current = await tx.posOrder.findFirst({
        where: { id: Number(id), status: "PAID", ...(branchIds ? { branchId: { in: branchIds } } : {}) },
        select: POS_ORDER_PICK_REQUEST_SELECT,
      });
      if (!current) return null;
      const { note: serviceNote, meta } = decodePosOrderNote(current.note);
      const note = `${serviceNote || ""}${serviceNote ? "\n" : ""}Warehouse từ chối xuất: ${reason}`;
      const claimed = await tx.posOrder.updateMany({ where: { id: current.id, status: "PAID" }, data: { status: "CANCELLED", note: encodePosOrderNote(note, meta) } });
      if (claimed.count !== 1) throw { status: 409, message: "POS order was already processed", code: "POS_ORDER_ALREADY_PROCESSED" };
      await releasePosInventory(tx, { branchId: current.branch.id, items: current.items });
      await tx.payment.updateMany({ where: { posOrderId: current.id }, data: { status: "CANCELLED" } });
      const updated = await tx.posOrder.findUnique({ where: { id: current.id }, select: POS_ORDER_PICK_REQUEST_SELECT });
      await notifyUsers(tx, [{ id: current.staff?.id }].filter((item) => item.id), {
        title: `Warehouse từ chối xuất đơn POS #${current.id}`,
        message: reason,
      });
      return { type: "pos", ...normalizePosOrder(updated) };
    }

    if (type === "online") {
      const current = await tx.order.findFirst({
        where: { id: Number(id), status: "PREPARING", ...(branchIds ? { branchId: { in: branchIds } } : {}) },
        select: completeOnlinePickOrderSelect,
      });
      if (!current) return null;
      const note = `${current.note || ""}${current.note ? "\n" : ""}Warehouse từ chối xuất: ${reason}`;
      const claimed = await tx.order.updateMany({ where: { id: current.id, status: "PREPARING" }, data: { status: "CONFIRMED", note } });
      if (claimed.count !== 1) throw { status: 409, message: "Online order was already processed", code: "ONLINE_ORDER_ALREADY_PROCESSED" };
      await settleOrderAllocations(tx, current.id, "RELEASE", `Warehouse rejected pick request: ${reason}`);
      await tx.orderStatusHistory.create({ data: { orderId: current.id, oldStatus: "PREPARING", newStatus: "CONFIRMED", changedBy: Number(actorId) } });
      const updated = await tx.order.findUnique({
        where: { id: current.id },
        select: completeOnlinePickOrderSelect,
      });
      await notifyRole(tx, {
        roleName: ROLES.CUSTOMER_SERVICE_STAFF,
        branchId: current.branchId,
        title: `Warehouse từ chối xuất đơn online #${current.id}`,
        message: reason,
        entityType: "ORDER",
        entityId: current.id,
        actionUrl: "/staff/service-staff?section=onlineOrders",
      });
      return { type: "online", ...normalizeOrderCustomer(updated) };
    }

    throw { status: 400, message: "Invalid pick request type", code: "VALIDATION_ERROR" };
  }, { timeout: 60000, maxWait: 10000 });
}

export {
  completeOnlinePickRequest,
  completePosPickRequest,
  listWarehousePickRequests,
  rejectWarehousePickRequest,
};
