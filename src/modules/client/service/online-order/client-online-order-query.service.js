import prisma from "@/config/prisma.js";
import { parseOptionalDate } from "@/shared/utils/date.js";
import {
  pagination,
  toNumber,
} from "@/modules/client/service/client-service.helpers.js";

async function getOnlineOrder(customerId, orderId) {
  const order = await prisma.order.findFirst({
    where: {
      id: Number(orderId),
      customerId: Number(customerId),
    },
    select: {
      id: true,
      code: true,
      status: true,
      paymentMethod: true,
      totalAmount: true,
      shippingFee: true,
      shippingProvider: true,
      shippingOrderCode: true,
      trackingUrl: true,
      shippingAddress: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      payments: {
        select: { id: true, method: true, amount: true, status: true },
      },
      items: {
        select: {
          id: true,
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
                orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                take: 1,
                select: { imageUrl: true },
              },
            },
          },
        },
      },
    },
  });

  if (!order) {
    throw { status: 404, code: "ORDER_NOT_FOUND", message: "Order not found" };
  }

  return {
    ...order,
    totalAmount: toNumber(order.totalAmount),
    shippingFee: toNumber(order.shippingFee),
    items: order.items.map((item) => ({
      ...item,
      price: toNumber(item.price),
    })),
    payments: order.payments.map((payment) => ({
      ...payment,
      amount: toNumber(payment.amount),
    })),
  };
}

async function listOnlineOrders(customerId, query = {}) {
  const page = Number(query.page || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));

  const where = {
    customerId: Number(customerId),
  };

  const statusFilters = {
    processing: ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING"],
    shipping: ["READY_TO_SHIP", "SHIPPING"],
    completed: ["DELIVERED"],
    cancelled: ["CANCELLED"],
  };
  const requestedStatus = String(query.status || "").trim();

  if (requestedStatus && requestedStatus.toLowerCase() !== "all") {
    const mappedStatuses = statusFilters[requestedStatus.toLowerCase()];
    where.status = mappedStatuses ? { in: mappedStatuses } : requestedStatus;
  }

  const search = String(query.search || "").trim();
  if (search) {
    where.OR = [
      { code: { contains: search, mode: "insensitive" } },
      { shippingAddress: { contains: search, mode: "insensitive" } },
      { note: { contains: search, mode: "insensitive" } },
    ];
  }

  const dateFrom = parseOptionalDate(query.dateFrom);
  const dateTo = parseOptionalDate(query.dateTo, { endOfDay: true });
  if (dateFrom || dateTo) {
    where.createdAt = {
      ...(dateFrom ? { gte: dateFrom } : {}),
      ...(dateTo ? { lte: dateTo } : {}),
    };
  }

  const [items, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        code: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingAddress: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        items: {
          select: {
            id: true,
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
                  orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                  take: 1,
                  select: { imageUrl: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.order.count({ where }),
  ]);

  return {
    items: items.map((order) => ({
      ...order,
      totalAmount: toNumber(order.totalAmount),
      shippingFee: toNumber(order.shippingFee),
      items: order.items.map((item) => ({
        ...item,
        price: toNumber(item.price),
      })),
    })),
    total,
  };
}

export {
  getOnlineOrder,
  listOnlineOrders,
};
