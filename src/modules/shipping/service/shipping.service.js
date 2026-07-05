import prisma from "@/config/prisma.js";
import env from "@/config/env.js";
import { calculateFee as calculateGhnFee } from "./ghn.service.js";
import { createMockShippingOrder } from "./mock-shipping.service.js";

function getGhnShopId(branch) {
  let shopMap;
  try {
    shopMap = JSON.parse(env.GHN_SHOP_ID_MAP || "{}");
  } catch {
    throw { status: 500, code: "GHN_SHOP_MAP_INVALID", message: "GHN_SHOP_ID_MAP không phải JSON hợp lệ" };
  }
  const email = String(branch?.email || "").trim().toLowerCase();
  const normalizedMap = Object.fromEntries(
    Object.entries(shopMap).map(([key, value]) => [key.trim().toLowerCase(), String(value)]),
  );
  if (!email || !normalizedMap[email]) {
    throw {
      status: 500,
      code: "GHN_SHOP_NOT_CONFIGURED",
      message: `Chưa cấu hình GHN shop_id cho chi nhánh ${branch?.email || branch?.name || branch?.id || "không xác định"}`,
    };
  }
  return normalizedMap[email];
}

async function calculateFee(payload) {
  const branch = await prisma.branch.findUnique({ where: { id: payload.branchId } });
  if (!branch) throw { status: 404, code: "BRANCH_NOT_FOUND", message: "Không tìm thấy chi nhánh" };
  return calculateGhnFee(getGhnShopId(branch), payload);
}

const orderSelect = {
  id: true, code: true, status: true, paymentMethod: true, totalAmount: true, shippingFee: true,
  shippingProvider: true, shippingOrderCode: true, trackingUrl: true, trackingNumber: true,
  shippingAddress: true, note: true, createdAt: true,
  branch: { select: { id: true, name: true, email: true } },
  customer: {
    select: {
      id: true,
      fullName: true,
      email: true,
      profiles: { select: { phone: true }, orderBy: { isDefault: "desc" }, take: 1 },
    },
  },
  assignedStaff: { select: { id: true, fullName: true } },
  items: { select: { id: true, productId: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
  payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
  statusHistories: { select: { id: true, oldStatus: true, newStatus: true, changedAt: true, changer: { select: { id: true, fullName: true } } }, orderBy: { changedAt: "desc" }, take: 12 },
};

function normalizeOrderCustomer(order) {
  if (!order?.customer) return order;
  const { profiles = [], ...customer } = order.customer;
  return { ...order, customer: { ...customer, phone: profiles[0]?.phone || null } };
}

async function createShippingOrder(orderId, actorId) {
  const order = await prisma.order.findUnique({ where: { id: Number(orderId) }, include: { branch: true, items: { include: { product: true } } } });
  if (!order) throw { status: 404, code: "ORDER_NOT_FOUND", message: "Không tìm thấy đơn hàng" };
  if (order.status !== "READY_TO_SHIP") {
    throw { status: 400, code: "SHIPPING_ORDER_NOT_READY", message: "Chỉ được tạo vận đơn khi đơn hàng đã READY_TO_SHIP" };
  }

  // Demo safety: shipment creation is always local. GHN is only used for
  // master data and fee calculation, regardless of a stale env value.
  const shipping = createMockShippingOrder(order.id);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: order.id }, data: { status: "SHIPPING", assignedStaffId: Number(actorId), shippedAt: new Date(), ...shipping } });
    await tx.orderStatusHistory.create({ data: { orderId: order.id, oldStatus: order.status, newStatus: "SHIPPING", changedBy: Number(actorId) } });
    return tx.order.findUnique({ where: { id: order.id }, select: orderSelect });
  });
  return normalizeOrderCustomer(updated);
}

async function handleMockWebhook({ shippingOrderCode, status }, actorId) {
  const order = await prisma.order.findFirst({ where: { shippingOrderCode }, select: { id: true, status: true, assignedStaffId: true, customerId: true } });
  if (!order) throw { status: 404, code: "ORDER_NOT_FOUND", message: "Không tìm thấy đơn hàng theo mã vận đơn" };
  if (status !== "DELIVERED") {
    throw { status: 400, code: "MOCK_STATUS_INVALID", message: "Mock webhook chỉ hỗ trợ trạng thái DELIVERED" };
  }
  const changedBy = Number(actorId || order.assignedStaffId || order.customerId);
  return prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: order.id }, data: { status: "DELIVERED", deliveredAt: new Date() } });
    if (order.status !== status) await tx.orderStatusHistory.create({ data: { orderId: order.id, oldStatus: order.status, newStatus: status, changedBy } });
    return normalizeOrderCustomer(await tx.order.findUnique({ where: { id: order.id }, select: orderSelect }));
  });
}

export { calculateFee, createShippingOrder, getGhnShopId, handleMockWebhook };
