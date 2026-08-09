import prisma from "@/config/prisma.js";
import env from "@/config/env.js";
import { calculateFee as calculateGhnFee } from "./ghn.service.js";
import { createMockShippingOrder } from "./mock-shipping.service.js";
import { resolveAdministrativeAddressToGhn } from "./admin-address-mapper.service.js";
import { settleCodPaymentOnDelivery } from "@/modules/payment/service/cod-payment.service.js";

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
  const resolvedAddress =
    payload.toDistrictId && payload.toWardCode
      ? {
          toDistrictId: Number(payload.toDistrictId),
          toWardCode: String(payload.toWardCode),
        }
      : await resolveAdministrativeAddressToGhn({
          provinceCode: payload.provinceId,
          provinceName: payload.provinceName,
          wardCode: payload.wardCode,
          wardName: payload.wardName,
        });

  return calculateGhnFee(getGhnShopId(branch), {
    serviceId: payload.serviceId,
    serviceTypeId: payload.serviceTypeId || 2,
    insuranceValue: payload.insuranceValue,
    weight: payload.weight || 3000,
    length: payload.length || 30,
    width: payload.width || 30,
    height: payload.height || 30,
    ...resolvedAddress,
  });
}

const orderSelect = {
  id: true, code: true, status: true, paymentMethod: true, totalAmount: true, shippingFee: true,
  depositAmount: true, codAmountDue: true, depositStatus: true, codDepositProvider: true,
  shippingProvider: true, shippingOrderCode: true, trackingUrl: true, trackingNumber: true,
  outboundEvidenceUrl: true,
  shippingAddress: true, note: true, createdAt: true, deliveredAt: true,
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
  payments: { select: { id: true, method: true, amount: true, status: true, purpose: true, paidAt: true } },
  statusHistories: { select: { id: true, oldStatus: true, newStatus: true, changedAt: true, changer: { select: { id: true, fullName: true } } }, orderBy: { changedAt: "desc" }, take: 12 },
};

function normalizeOrderCustomer(order) {
  if (!order?.customer) return order;
  const { profiles = [], ...customer } = order.customer;
  const [shippingName = "", shippingPhone = ""] = String(order.shippingAddress || "")
    .split("|")
    .map((part) => part.trim());
  return {
    ...order,
    customer: {
      ...customer,
      fullName: shippingName || customer.fullName,
      phone: profiles[0]?.phone || shippingPhone || null,
    },
  };
}

async function listMockShippingOrders() {
  const orders = await prisma.order.findMany({
    where: { status: "SHIPPING", shippingProvider: "MOCK_GHN" },
    select: orderSelect,
    orderBy: { shippedAt: "asc" },
  });

  return orders.map((order) => {
    const normalized = normalizeOrderCustomer(order);
    return {
      ...normalized,
      totalAmount: Number(normalized.totalAmount || 0),
      shippingFee: Number(normalized.shippingFee || 0),
      items: normalized.items.map((item) => ({ ...item, price: Number(item.price || 0) })),
    };
  });
}

async function completeMockShippingOrder(orderId, actorId) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: Number(orderId) },
      select: { id: true, status: true, customerId: true },
    });
    if (!order) {
      throw { status: 404, code: "ORDER_NOT_FOUND", message: "Không tìm thấy đơn hàng" };
    }
    if (order.status !== "SHIPPING") {
      throw { status: 400, code: "ORDER_NOT_SHIPPING", message: "Chỉ có thể hoàn thành đơn đang giao" };
    }

    const deliveredAt = new Date();
    await tx.order.update({
      where: { id: order.id },
      data: { status: "DELIVERED", deliveredAt },
    });
    await settleCodPaymentOnDelivery(tx, order.id, deliveredAt);
    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        oldStatus: "SHIPPING",
        newStatus: "DELIVERED",
        changedBy: Number(actorId),
      },
    });
    if (order.customerId) {
      await tx.notification.create({
        data: {
          userId: order.customerId,
          title: `Đơn hàng #${order.id} đã giao thành công`,
          message: "Đơn hàng đã được giao. Cảm ơn bạn đã mua sắm tại Roborock.",
        },
      });
    }

    return normalizeOrderCustomer(await tx.order.findUnique({
      where: { id: order.id },
      select: orderSelect,
    }));
  });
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
    const deliveredAt = new Date();
    await tx.order.update({ where: { id: order.id }, data: { status: "DELIVERED", deliveredAt } });
    await settleCodPaymentOnDelivery(tx, order.id, deliveredAt);
    if (order.status !== status) await tx.orderStatusHistory.create({ data: { orderId: order.id, oldStatus: order.status, newStatus: status, changedBy } });
    return normalizeOrderCustomer(await tx.order.findUnique({ where: { id: order.id }, select: orderSelect }));
  });
}

export {
  calculateFee,
  completeMockShippingOrder,
  createShippingOrder,
  getGhnShopId,
  handleMockWebhook,
  listMockShippingOrders,
};
