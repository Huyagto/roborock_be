import prisma from "@/config/prisma.js";

async function findScopedCustomerTicket(
  { customerId, ticketId },
  db = prisma,
) {
  return db.customerTicket.findFirst({
    where: {
      id: Number(ticketId),
      customerId: Number(customerId),
    },
    select: {
      id: true,
      customerId: true,
      branchId: true,
      orderId: true,
      productId: true,
      type: true,
      status: true,
      subject: true,
    },
  });
}

async function listTicketMediaAssets(ticketId, db = prisma) {
  return db.mediaAsset.findMany({
    where: {
      sourceRefs: {
        path: ["ticketId"],
        equals: Number(ticketId),
      },
    },
    select: {
      id: true,
      fileName: true,
      mediaType: true,
      mimeType: true,
      sizeBytes: true,
      cloudinaryUrl: true,
      publicPath: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
}

async function createTicketMediaAsset(data, db = prisma) {
  return db.mediaAsset.create({
    data,
    select: {
      id: true,
      fileName: true,
      mediaType: true,
      mimeType: true,
      sizeBytes: true,
      cloudinaryUrl: true,
      publicPath: true,
      createdAt: true,
    },
  });
}

export {
  createTicketMediaAsset,
  findScopedCustomerTicket,
  listTicketMediaAssets,
};
