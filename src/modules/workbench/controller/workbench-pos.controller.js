import * as service from "@/modules/workbench/service/workbench.service.js";
import { created, ok } from "./workbench.controller.helpers.js";

async function listPosOrders(req, res, next) {
  try {
    return ok(res, "POS orders retrieved successfully", await service.listPosOrders(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createPosSale(req, res, next) {
  try {
    return created(res, "POS sale created successfully", await service.createPosSale(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updatePosOrderStatus(req, res, next) {
  try {
    return ok(
      res,
      "POS order status updated successfully",
      await service.updatePosOrderStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function cancelPosOrder(req, res, next) {
  try {
    return ok(
      res,
      "POS order cancelled successfully",
      await service.cancelPosOrder(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listWarehousePickRequests(req, res, next) {
  try {
    return ok(res, "Warehouse pick requests retrieved successfully", await service.listWarehousePickRequests(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function completeWarehousePickRequest(req, res, next) {
  try {
    return ok(
      res,
      "Warehouse pick request completed successfully",
      await service.completeWarehousePickRequest(req.user.id, req.params.type, req.params.id),
    );
  } catch (error) {
    next(error);
  }
}

async function rejectWarehousePickRequest(req, res, next) {
  try {
    return ok(
      res,
      "Warehouse pick request rejected successfully",
      await service.rejectWarehousePickRequest(req.user.id, req.params.type, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

export {
  cancelPosOrder,
  completeWarehousePickRequest,
  createPosSale,
  listPosOrders,
  listWarehousePickRequests,
  rejectWarehousePickRequest,
  updatePosOrderStatus,
};
