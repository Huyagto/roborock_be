import { supportIntegrations } from "../../ports/support-integrations.ports.js";
import * as repository from "../../repository/support-attachment.repository.js";

async function findScopedCustomerTicket(customerId, ticketId) {
  const ticket = await repository.findScopedCustomerTicket({
    customerId,
    ticketId,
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
  return repository.listTicketMediaAssets(ticket.id);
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
      ? await supportIntegrations.uploadVideo(
          file.buffer,
          "roborock/customer-ticket-attachments",
        )
      : await supportIntegrations.uploadImage(
          file.buffer,
          "roborock/customer-ticket-attachments",
        );

    const created = await repository.createTicketMediaAsset({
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
