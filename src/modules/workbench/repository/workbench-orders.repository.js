import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { normalizeOrderCustomer } from "@/modules/workbench/repository/workbench.normalizers.js";
import {
  CUSTOMER_CONTACT_SELECT,
  ONLINE_ORDER_WORKBENCH_SELECT,
  POS_ORDER_PICK_REQUEST_SELECT,
  POS_ORDER_WORKBENCH_SELECT,
} from "@/modules/workbench/repository/workbench.selectors.js";
import {
  decimalToNumber,
  decodePosOrderNote,
  encodePosOrderNote,
  normalizePosOrder,
  splitShippingAddress,
} from "@/modules/workbench/repository/workbench.repository.helpers.js";
import {
  applyBranchInventoryConsumption,
  consumePosInventory,
  notifyRole,
  notifyUsers,
  planBranchInventoryConsumption,
  releasePosInventory,
  reservePosInventory,
} from "@/modules/workbench/repository/workbench-shared.repository.js";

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
      select: { id: true, pricePos: true },
    });
    const priceMap = new Map(products.map((product) => [product.id, decimalToNumber(product.pricePos)]));
    const orderItems = items.map((item) => ({
      productId: Number(item.productId),
      quantity: Number(item.quantity),
      price: Number(item.price ?? priceMap.get(Number(item.productId)) ?? 0),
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
      select: {
        id: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingAddress: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: CUSTOMER_CONTACT_SELECT },
        assignedStaff: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
      },
      orderBy: { createdAt: "asc" },
      take: 80,
    }),
  ]);

  return [
    ...posOrders.map((order) => ({ type: "pos", ...normalizePosOrder(order) })),
    ...onlineOrders.map((order) => ({ type: "online", ...normalizeOrderCustomer(order) })),
  ];
}

async function completePosPickRequest(id, { actorId, branchIds }) {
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
      data: { status: "COMPLETED" },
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
    await assignAvailableSerials(tx, { branchId: order.branchId, items: order.items, orderType: "POS" });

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
        newValue: { status: "COMPLETED" },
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
  status: true,
  paymentMethod: true,
  totalAmount: true,
  shippingFee: true,
  shippingProvider: true,
  shippingOrderCode: true,
  trackingUrl: true,
  shippingAddress: true,
  trackingNumber: true,
  note: true,
  createdAt: true,
  branchId: true,
  customerId: true,
  branch: { select: { id: true, name: true } },
  customer: { select: CUSTOMER_CONTACT_SELECT },
  assignedStaff: { select: { id: true, fullName: true } },
  items: { select: { id: true, productId: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
  payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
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

async function settleOrderAllocations(tx, orderId, mode, reason) {
  const allocations = await tx.inventoryAllocation.findMany({ where: { status: "CONFIRMED", orderItem: { orderId: Number(orderId) } } });
  for (const allocation of allocations) {
    const inventoryChanged = await tx.inventory.updateMany({ where: { warehouseId: allocation.warehouseId, productId: allocation.productId, reservedQuantity: { gte: allocation.quantity } }, data: { reservedQuantity: { decrement: allocation.quantity } } });
    const itemChanged = await tx.orderItem.updateMany({ where: { id: allocation.orderItemId, allocatedQuantity: { gte: allocation.quantity } }, data: { allocatedQuantity: { decrement: allocation.quantity } } });
    if (inventoryChanged.count !== 1 || itemChanged.count !== 1) {
      throw { status: 409, code: "INVALID_INVENTORY_RESERVATION", message: "Online order reservation is missing or has already been processed" };
    }
    await tx.inventoryAllocation.update({ where: { id: allocation.id }, data: mode === "CONSUME" ? { status: "CONSUMED", consumedAt: new Date(), releaseReason: reason } : { status: "RELEASED", releasedAt: new Date(), releaseReason: reason } });
  }
}

async function assignAvailableSerials(tx, { branchId, items, orderType }) {
  for (const item of items) {
    const serials = await tx.productSerial.findMany({ where: { productId: item.productId, orderItemId: null, posOrderItemId: null, receiptItem: { receipt: { warehouse: { branchId: Number(branchId) } } } }, orderBy: { createdAt: "asc" }, take: Number(item.quantity) });
    if (!serials.length) continue;
    await tx.productSerial.updateMany({ where: { id: { in: serials.map((serial) => serial.id) } }, data: orderType === "ONLINE" ? { orderItemId: item.id } : { posOrderItemId: item.id } });
  }
}

async function completeOnlinePickRequest(id, { actorId }) {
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
    await assignAvailableSerials(tx, { branchId: order.branchId, items: order.items, orderType: "ONLINE" });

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
      },
      select: completeOnlinePickOrderSelect,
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

async function listOnlineOrders({ branchIds, status }) {
  return prisma.order.findMany({
    where: {
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      ...(status ? { status } : {}),
    },
    select: ONLINE_ORDER_WORKBENCH_SELECT,
    orderBy: { createdAt: "desc" },
    take: 80,
  }).then((orders) => orders.map(normalizeOrderCustomer));
}

async function updateOnlineOrderDetails(id, payload = {}) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        customerId: true,
        shippingAddress: true,
        customer: { select: CUSTOMER_CONTACT_SELECT },
      },
    });

    if (!current) return null;

    const currentShipping = splitShippingAddress(current.shippingAddress);
    const nextName = payload.customerName ?? current.customer?.fullName ?? currentShipping.name;
    const nextPhone = payload.customerPhone ?? current.customer?.profiles?.[0]?.phone ?? currentShipping.phone;
    const nextEmail = payload.customerEmail ?? current.customer?.email ?? currentShipping.email;
    const nextAddress = payload.shippingAddressLine ?? currentShipping.address;
    const nextShippingAddress = [nextName, nextPhone, nextEmail, nextAddress].filter(Boolean).join(" | ");

    if (current.customerId && (payload.customerName !== undefined || payload.customerEmail !== undefined)) {
      await tx.user.update({
        where: { id: current.customerId },
        data: {
          ...(payload.customerName !== undefined ? { fullName: payload.customerName || null } : {}),
          ...(payload.customerEmail !== undefined ? { email: payload.customerEmail || null } : {}),
        },
      });
      if (payload.customerPhone !== undefined) {
        const defaultProfile = current.customer?.profiles?.[0];
        if (defaultProfile?.id) {
          await tx.profile.update({
            where: { id: defaultProfile.id },
            data: { phone: payload.customerPhone || null },
          });
        } else {
          await tx.profile.create({
            data: { userId: current.customerId, phone: payload.customerPhone || null, isDefault: true },
          });
        }
      }
    }

    if (current.customerId && payload.customerPhone !== undefined) {
      const currentProfileId = current.customer?.profiles?.[0]?.id;
      if (currentProfileId) {
        await tx.profile.update({
          where: { id: currentProfileId },
          data: { phone: payload.customerPhone || null },
        });
      } else {
        await tx.profile.create({
          data: {
            userId: current.customerId,
            phone: payload.customerPhone || null,
            isDefault: true,
          },
        });
      }
    }

    await tx.order.update({
      where: { id: Number(id) },
      data: {
        ...(nextShippingAddress ? { shippingAddress: nextShippingAddress } : {}),
        ...(payload.note !== undefined ? { note: payload.note || null } : {}),
        ...(payload.branchId !== undefined ? { branchId: Number(payload.branchId) } : {}),
      },
    });

    return tx.order.findUnique({
      where: { id: Number(id) },
      select: ONLINE_ORDER_WORKBENCH_SELECT,
      }).then(normalizeOrderCustomer);
  });
}

async function updateOnlineOrderStatus(id, { status, actorId, shipping }) {
  const dateFields = {
    CONFIRMED: "confirmedAt",
    READY_TO_SHIP: "packedAt",
    SHIPPING: "shippedAt",
    DELIVERED: "deliveredAt",
    CANCELLED: "cancelledAt",
  };

  return prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        status: true,
        branchId: true,
        customerId: true,
        branch: { select: { name: true } },
      },
    });
    if (!current) return null;

    if (status === "CANCELLED") await settleOrderAllocations(tx, current.id, "RELEASE", "Online order cancelled");

    const data = {
      status,
      assignedStaffId: Number(actorId),
      ...(dateFields[status] ? { [dateFields[status]]: new Date() } : {}),
      ...(shipping ? {
        shippingProvider: shipping.shippingProvider,
        shippingOrderCode: shipping.shippingOrderCode,
        trackingUrl: shipping.trackingUrl,
        trackingNumber: shipping.shippingOrderCode,
      } : {}),
    };

    await tx.order.update({ where: { id: Number(id) }, data });
    await tx.orderStatusHistory.create({
      data: {
        orderId: Number(id),
        oldStatus: current.status,
        newStatus: status,
        changedBy: Number(actorId),
      },
    });

    const updated = await tx.order.findUnique({
      where: { id: Number(id) },
      select: ONLINE_ORDER_WORKBENCH_SELECT,
    });

    if (status === "PREPARING") {
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.branchId,
        title: `Online order #${current.id} cần lấy hàng`,
        message: `Service đã chuyển đơn tại ${current.branch?.name || "chi nhánh"} sang ${status}. Warehouse cần xác nhận tồn và xuất hàng.`,
        actionUrl: "/staff/warehouse-staff?section=outboundQueue&queue=orders",
      });
    }

    if (status === "SHIPPING") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đang giao`,
        message: "Đơn hàng của bạn đã được bàn giao để vận chuyển.",
      });
    }

    if (status === "DELIVERED") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đã hoàn tất`,
        message: "Cảm ơn bạn đã mua hàng. Bạn có thể gửi phản hồi hoặc yêu cầu hỗ trợ nếu cần.",
      });
    }

    if (status === "CANCELLED") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đã hủy`,
        message: "Đơn hàng đã được hủy. Vui lòng liên hệ chăm sóc khách hàng nếu cần hỗ trợ thêm.",
      });
    }

    return normalizeOrderCustomer(updated);
  });
}

export {
  cancelPosOrder,
  completeOnlinePickRequest,
  completePosPickRequest,
  createPosSale,
  getPosOrder,
  listOnlineOrders,
  listPosOrders,
  listWarehousePickRequests,
  rejectWarehousePickRequest,
  updateOnlineOrderDetails,
  updateOnlineOrderStatus,
  updatePosOrderStatus,
};
