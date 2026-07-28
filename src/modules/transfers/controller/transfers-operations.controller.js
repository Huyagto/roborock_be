import * as service from "@/modules/transfers/service/transfers-operations.service.js";
import { normalizeWorkbenchResponseData } from "@/shared/responses/normalize-operational-response.js";
import success from "@/shared/responses/success.js";

function respond(res, status, message, data) {
  return success(
    res,
    status,
    message,
    normalizeWorkbenchResponseData(data),
  );
}

async function listTransfers(req, res, next) {
  try {
    return respond(
      res,
      200,
      "Transfers retrieved successfully",
      await service.listTransfers(req.user.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function getTransferDetail(req, res, next) {
  try {
    return respond(
      res,
      200,
      "Transfer retrieved successfully",
      await service.getTransferDetail(req.user.id, req.params.id),
    );
  } catch (error) {
    next(error);
  }
}

async function createTransfer(req, res, next) {
  try {
    return respond(
      res,
      201,
      "Transfer created successfully",
      await service.createTransferRequest(req.user.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function updateTransferStatus(req, res, next) {
  try {
    return respond(
      res,
      200,
      "Transfer status updated successfully",
      await service.updateTransferStatus(
        req.user.id,
        req.params.id,
        req.validated,
      ),
    );
  } catch (error) {
    next(error);
  }
}

async function listTransferReceiverOptions(req, res, next) {
  try {
    return respond(
      res,
      200,
      "Eligible receiving warehouse staff retrieved",
      await service.listTransferReceiverOptions(
        req.user.id,
        req.params.id,
      ),
    );
  } catch (error) {
    next(error);
  }
}

async function assignTransferReceiver(req, res, next) {
  try {
    return respond(
      res,
      200,
      "Transfer receiver assigned",
      await service.assignTransferReceiver(
        req.user.id,
        req.params.id,
        req.validated,
      ),
    );
  } catch (error) {
    next(error);
  }
}

async function resolveTransferDiscrepancy(req, res, next) {
  try {
    return respond(
      res,
      200,
      "Transfer discrepancy resolved successfully",
      await service.resolveTransferDiscrepancy(
        req.user.id,
        req.params.id,
        req.params.discrepancyId,
        req.validated,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export {
  assignTransferReceiver,
  createTransfer,
  getTransferDetail,
  listTransferReceiverOptions,
  listTransfers,
  resolveTransferDiscrepancy,
  updateTransferStatus,
};
