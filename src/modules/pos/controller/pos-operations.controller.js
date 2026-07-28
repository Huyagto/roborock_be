import * as service from "@/modules/pos/service/pos-operations.service.js";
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

function listPosOrders(req, res, next) {
  return send(
    res,
    next,
    200,
    "POS orders retrieved successfully",
    () => service.listPosOrders(req.user.id, req.validated),
  );
}

function createPosSale(req, res, next) {
  return send(
    res,
    next,
    201,
    "POS sale created successfully",
    () => service.createPosSale(req.user.id, req.validated),
  );
}

function updatePosOrderStatus(req, res, next) {
  return send(
    res,
    next,
    200,
    "POS order status updated successfully",
    () => service.updatePosOrderStatus(
      req.user.id,
      req.params.id,
      req.validated,
    ),
  );
}

function cancelPosOrder(req, res, next) {
  return send(
    res,
    next,
    200,
    "POS order cancelled successfully",
    () => service.cancelPosOrder(
      req.user.id,
      req.params.id,
      req.validated,
    ),
  );
}

function getPosOrderInvoice(req, res, next) {
  return send(
    res,
    next,
    200,
    "POS order invoice retrieved successfully",
    () => service.getPosOrderInvoice(req.user.id, req.params.id),
  );
}

async function exportPosOrderInvoice(req, res, next) {
  try {
    const exported = await service.exportPosOrderInvoice(
      req.user.id,
      req.params.id,
      req.validated.format,
    );
    res.setHeader("Content-Type", exported.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${exported.fileName}"`,
    );
    return res.send(exported.body);
  } catch (error) {
    next(error);
  }
}

export {
  cancelPosOrder,
  createPosSale,
  exportPosOrderInvoice,
  getPosOrderInvoice,
  listPosOrders,
  updatePosOrderStatus,
};
