import prisma from "@/config/prisma.js";

async function listCustomerOrdersForAssistant(customerId, db = prisma) {
  return db.order.findMany({
    where: { customerId: Number(customerId) },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: {
      id: true,
      code: true,
      status: true,
      createdAt: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
      items: {
        select: {
          productId: true,
          quantity: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
            },
          },
        },
      },
    },
  });
}

export { listCustomerOrdersForAssistant };
