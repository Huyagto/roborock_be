import * as repository from "@/modules/orders/repository/orders-storefront.repository.js";
import { parseOptionalDate } from "@/shared/utils/date.js";

const STATUS_FILTERS = Object.freeze({
  processing: ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING"],
  shipping: ["READY_TO_SHIP", "SHIPPING"],
  completed: ["DELIVERED"],
  cancelled: ["CANCELLED"],
});

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

function normalizeOrderItem(item) {
  return {
    ...item,
    price: toNumber(item.price),
  };
}

function normalizeOrder(order, { includePayments = false } = {}) {
  return {
    ...order,
    totalAmount: toNumber(order.totalAmount),
    shippingFee: toNumber(order.shippingFee),
    depositAmount: toNumber(order.depositAmount),
    codAmountDue: toNumber(order.codAmountDue),
    items: order.items.map(normalizeOrderItem),
    ...(includePayments
      ? {
          payments: order.payments.map((payment) => ({
            ...payment,
            amount: toNumber(payment.amount),
          })),
        }
      : {}),
  };
}

async function getOrderById(customerId, orderId) {
  const order = await repository.findCustomerOrderById({
    customerId,
    orderId,
  });

  if (!order) {
    throw {
      status: 404,
      code: "ORDER_NOT_FOUND",
      message: "Order not found",
    };
  }

  return normalizeOrder(order, { includePayments: true });
}

async function listOrders(customerId, query = {}) {
  const page = Number(query.page || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
  const requestedStatus = String(query.status || "").trim();
  const normalizedStatus = requestedStatus.toLowerCase();
  const status =
    requestedStatus && normalizedStatus !== "all"
      ? STATUS_FILTERS[normalizedStatus] || requestedStatus
      : undefined;
  const search = String(query.search || "").trim();
  const dateFrom = parseOptionalDate(query.dateFrom);
  const dateTo = parseOptionalDate(query.dateTo, { endOfDay: true });

  const { items, total } = await repository.listCustomerOrders({
    customerId,
    status,
    search,
    dateFrom,
    dateTo,
    skip: (page - 1) * limit,
    take: limit,
  });

  return {
    items: items.map((order) => normalizeOrder(order)),
    total,
  };
}

export {
  getOrderById,
  listOrders,
};
