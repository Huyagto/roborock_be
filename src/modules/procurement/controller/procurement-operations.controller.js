import * as service from "@/modules/procurement/service/procurement-operations.service.js";
import { normalizeWorkbenchResponseData } from "@/shared/responses/normalize-operational-response.js";
import success from "@/shared/responses/success.js";

async function send(res, next, status, message, operation) {
  try {
    return success(
      res,
      status,
      message,
      normalizeWorkbenchResponseData(await operation()),
    );
  } catch (error) {
    next(error);
  }
}

function listProcurementRequests(req, res, next) {
  return send(
    res,
    next,
    200,
    "Procurement requests retrieved successfully",
    () => service.listProcurementRequests(
      req.user.id,
      req.validated,
    ),
  );
}

function getProcurementRequestDetail(req, res, next) {
  return send(
    res,
    next,
    200,
    "Procurement request retrieved successfully",
    () => service.getProcurementRequestDetail(
      req.user.id,
      req.params.id,
    ),
  );
}

function createProcurementRequest(req, res, next) {
  return send(
    res,
    next,
    201,
    "Procurement request created successfully",
    () => service.createProcurementRequest(
      req.user.id,
      req.validated,
    ),
  );
}

function listProcurementApprovalHistory(req, res, next) {
  return send(
    res,
    next,
    200,
    "Procurement approval history retrieved successfully",
    () => service.listProcurementApprovalHistory(
      req.user.id,
      req.validated,
    ),
  );
}

function updateProcurementRequestStatus(req, res, next) {
  return send(
    res,
    next,
    200,
    "Procurement request status updated successfully",
    () => service.updateProcurementRequestStatus(
      req.user.id,
      req.params.id,
      req.validated,
    ),
  );
}

function getProcurementSourcingOptions(req, res, next) {
  return send(
    res,
    next,
    200,
    "Procurement sourcing options retrieved successfully",
    () => service.getProcurementSourcingOptions(
      req.user.id,
      req.params.id,
    ),
  );
}

function createProcurementInternalTransfer(req, res, next) {
  return send(
    res,
    next,
    201,
    "Internal transfer created from procurement request",
    () => service.createProcurementInternalTransfer(
      req.user.id,
      req.params.id,
      req.validated,
    ),
  );
}

export {
  createProcurementInternalTransfer,
  createProcurementRequest,
  getProcurementRequestDetail,
  getProcurementSourcingOptions,
  listProcurementApprovalHistory,
  listProcurementRequests,
  updateProcurementRequestStatus,
};
