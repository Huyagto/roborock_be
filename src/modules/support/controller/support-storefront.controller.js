import * as service from "@/modules/support/service/support-storefront.service.js";
import success from "@/shared/responses/success.js";

async function createCustomerTicket(req, res, next) {
  try {
    return success(res, 201, "Customer ticket created successfully", await service.createCustomerTicket(req.user.id, req.validated));
  } catch (err) {
    next(err);
  }
}

async function analyzeSupportAssistant(req, res, next) {
  try {
    return success(res, 200, "Support assistant analyzed successfully", await service.analyzeSupportAssistant(req.user.id, req.validated));
  } catch (err) {
    next(err);
  }
}

async function createCustomerTicketWithAssistant(req, res, next) {
  try {
    return success(
      res,
      201,
      "Customer ticket created with assistant successfully",
      await service.createCustomerTicketWithAssistant(req.user.id, req.validated),
    );
  } catch (err) {
    next(err);
  }
}

async function listCustomerTickets(req, res, next) {
  try {
    return success(res, 200, "Customer tickets retrieved successfully", await service.listCustomerTickets(req.user.id, req.validated));
  } catch (err) {
    next(err);
  }
}

async function getCustomerTicketDetail(req, res, next) {
  try {
    return success(res, 200, "Customer ticket retrieved successfully", await service.getCustomerTicketDetail(req.user.id, req.params.reference));
  } catch (err) {
    next(err);
  }
}

async function listCustomerTicketAttachments(req, res, next) {
  try {
    return success(
      res,
      200,
      "Customer ticket attachments retrieved successfully",
      await service.listCustomerTicketAttachments(req.user.id, req.params.id),
    );
  } catch (err) {
    next(err);
  }
}

async function uploadCustomerTicketAttachments(req, res, next) {
  try {
    return success(
      res,
      201,
      "Customer ticket attachments uploaded successfully",
      await service.uploadCustomerTicketAttachments(req.user.id, req.params.id, req.files),
    );
  } catch (err) {
    next(err);
  }
}

export {
  createCustomerTicket,
  analyzeSupportAssistant,
  createCustomerTicketWithAssistant,
  listCustomerTickets,
  getCustomerTicketDetail,
  listCustomerTicketAttachments,
  uploadCustomerTicketAttachments,
};
