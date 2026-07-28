import prisma from "@/config/prisma.js";
import { uploadImage, uploadVideo } from "@/config/cloudinary.js";

async function findScopedCustomerTicket(customerId, ticketId, db = prisma) {
  const ticket = await db.customerTicket.findFirst({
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

  if (!ticket) {
    throw {
      status: 404,
      code: "TICKET_NOT_FOUND",
      message: "Customer ticket not found",
    };
  }

  return ticket;
}

async function listCustomerTicketAttachments(customerId, ticketId) {
  const ticket = await findScopedCustomerTicket(customerId, ticketId);
  return prisma.mediaAsset.findMany({
    where: {
      sourceRefs: {
        path: ["ticketId"],
        equals: Number(ticket.id),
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

async function uploadCustomerTicketAttachments(customerId, ticketId, files = []) {
  const ticket = await findScopedCustomerTicket(customerId, ticketId);
  if (ticket.type === "WARRANTY") throw { status: 403, code: "WARRANTY_EVIDENCE_READ_ONLY", message: "Ảnh chứng từ bảo hành do Technical ghi nhận khi tiếp nhận sản phẩm" };
  const normalizedFiles = Array.isArray(files) ? files.slice(0, 5) : [];

  if (!normalizedFiles.length) {
    throw {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "At least one attachment is required",
    };
  }

  const uploadedAssets = [];
  for (const file of normalizedFiles) {
    const isVideo = file.mimetype?.startsWith("video/");
    const cloudinaryUrl = isVideo
      ? await uploadVideo(file.buffer, "roborock/customer-ticket-attachments")
      : await uploadImage(file.buffer, "roborock/customer-ticket-attachments");

    const created = await prisma.mediaAsset.create({
      data: {
        publicPath: cloudinaryUrl,
        localPath: null,
        fileName: file.originalname,
        mediaType: isVideo ? "VIDEO" : "IMAGE",
        mimeType: file.mimetype,
        sizeBytes: file.size,
        cloudinaryUrl,
        sourceRefs: {
          ticketId: Number(ticket.id),
          customerId: Number(customerId),
          branchId: ticket.branchId ? Number(ticket.branchId) : null,
          orderId: ticket.orderId ? Number(ticket.orderId) : null,
          productId: ticket.productId ? Number(ticket.productId) : null,
          ticketType: ticket.type,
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
    });

    uploadedAssets.push(created);
  }

  return uploadedAssets;
}

export {
  findScopedCustomerTicket,
  listCustomerTicketAttachments,
  uploadCustomerTicketAttachments,
};
