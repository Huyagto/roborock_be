import prisma from "@/config/prisma.js";

const productSelect = {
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
};

const itemSelect = {
  id: true,
  quantity: true,
  price: true,
  product: { select: productSelect },
};

const orderListSelect = {
  id: true,
  code: true,
  status: true,
  paymentMethod: true,
  totalAmount: true,
  shippingFee: true,
  depositAmount: true,
  codAmountDue: true,
  depositStatus: true,
  codDepositProvider: true,
  outboundEvidenceUrl: true,
  shippingAddress: true,
  createdAt: true,
  branch: { select: { id: true, name: true } },
  items: { select: itemSelect },
};

const orderDetailSelect = {
  ...orderListSelect,
  shippingProvider: true,
  shippingOrderCode: true,
  trackingUrl: true,
  payments: {
    select: {
      id: true,
      method: true,
      amount: true,
      status: true,
      purpose: true,
    },
  },
};

const createdOrderSelect = {
  id: true,
  code: true,
  branchId: true,
  status: true,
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
  note: true,
  createdAt: true,
  branch: { select: { id: true, name: true } },
  customer: { select: { id: true, fullName: true, email: true } },
  items: {
    select: {
      id: true,
      quantity: true,
      price: true,
      product: { select: { id: true, name: true, sku: true } },
    },
  },
  payments: {
    select: {
      id: true,
      method: true,
      amount: true,
      status: true,
      purpose: true,
    },
  },
};

function generateOrderCode(id, createdAt = new Date()) {
  const baseDate = createdAt instanceof Date ? createdAt : new Date(createdAt);
  const datePart = [
    baseDate.getFullYear(),
    String(baseDate.getMonth() + 1).padStart(2, "0"),
    String(baseDate.getDate()).padStart(2, "0"),
  ].join("");
  const raw = `${id}-${baseDate.toISOString()}`;
  let hash = 0;
  for (let index = 0; index < raw.length; index += 1) {
    hash = (hash * 33 + raw.charCodeAt(index)) % 2176782336;
  }
  const suffix = hash
    .toString(36)
    .toUpperCase()
    .padStart(6, "0")
    .slice(-6);
  return `RBV-${datePart}-${suffix}`;
}

function buildCustomerOrderWhere({
  customerId,
  status,
  search,
  dateFrom,
  dateTo,
}) {
  return {
    customerId: Number(customerId),
    ...(status
      ? {
          status: Array.isArray(status)
            ? { in: status }
            : status,
        }
      : {}),
    ...(search
      ? {
          OR: [
            { code: { contains: search, mode: "insensitive" } },
            {
              shippingAddress: {
                contains: search,
                mode: "insensitive",
              },
            },
            { note: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(dateFrom || dateTo
      ? {
          createdAt: {
            ...(dateFrom ? { gte: dateFrom } : {}),
            ...(dateTo ? { lte: dateTo } : {}),
          },
        }
      : {}),
  };
}

async function findCustomerOrderById({ customerId, orderId }) {
  return prisma.order.findFirst({
    where: {
      id: Number(orderId),
      customerId: Number(customerId),
    },
    select: orderDetailSelect,
  });
}

async function listCustomerOrders({
  customerId,
  status,
  search,
  dateFrom,
  dateTo,
  skip,
  take,
}) {
  const where = buildCustomerOrderWhere({
    customerId,
    status,
    search,
    dateFrom,
    dateTo,
  });
  const [items, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: orderListSelect,
    }),
    prisma.order.count({ where }),
  ]);

  return { items, total };
}

async function findAvailableProducts(productIds) {
  return prisma.product.findMany({
    where: {
      id: { in: productIds.map(Number) },
      status: "ACTIVE",
      displayStatus: "ACTIVE",
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      sku: true,
      priceOnline: true,
      weight: true,
      warrantyMonths: true,
    },
  });
}

async function createStorefrontOrderRecord(
  tx,
  {
    branchId,
    customerId,
    items,
    note,
    paymentMethod,
    codDepositProvider,
    depositAmount,
    codAmountDue,
    shippingAddress,
    shippingFee,
    totalAmount,
  },
  {
    afterCreate,
    status,
    depositStatus,
    createPendingCodPayment,
  } = {},
) {
  const isCod = paymentMethod === "COD";
  const initialStatus =
    status || (isCod ? "AWAITING_DEPOSIT" : "PENDING_CONFIRMATION");
  const initialDepositStatus =
    depositStatus || (isCod ? "AWAITING_PAYMENT" : "NOT_REQUIRED");
  const shouldCreatePendingCodPayment =
    createPendingCodPayment ?? isCod;
  const temporaryOrderCode =
    "TMP-" + customerId + "-" + Date.now() + "-" + Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase();
  const createdOrder = await tx.order.create({
    data: {
      customerId: Number(customerId),
      code: temporaryOrderCode,
      branchId: Number(branchId),
      shippingAddress,
      paymentMethod,
      codDepositProvider: isCod ? codDepositProvider : null,
      depositAmount,
      codAmountDue,
      depositStatus: initialDepositStatus,
      status: initialStatus,
      totalAmount,
      shippingFee,
      note,
      items: { create: items },
      ...(shouldCreatePendingCodPayment
        ? {
            payments: {
              create: {
                method: codDepositProvider,
                purpose: "COD_DEPOSIT",
                amount: depositAmount,
                status: "PENDING",
              },
            },
          }
        : {}),
    },
    select: { id: true, createdAt: true },
  });
  const order = await tx.order.update({
    where: { id: createdOrder.id },
    data: {
      code: generateOrderCode(
        createdOrder.id,
        createdOrder.createdAt,
      ),
    },
    select: createdOrderSelect,
  });

  await tx.orderStatusHistory.create({
    data: {
      orderId: order.id,
      oldStatus: null,
      newStatus: initialStatus,
      changedBy: Number(customerId),
    },
  });

  if (afterCreate) {
    await afterCreate({ db: tx, order });
  }

  return order;
}

async function createStorefrontOrder(data, options = {}) {
  return prisma.$transaction(
    (tx) => createStorefrontOrderRecord(tx, data, options),
    { timeout: 15000, maxWait: 10000 },
  );
}
export {
  createStorefrontOrder,
  createStorefrontOrderRecord,
  findAvailableProducts,
  findCustomerOrderById,
  listCustomerOrders,
};
