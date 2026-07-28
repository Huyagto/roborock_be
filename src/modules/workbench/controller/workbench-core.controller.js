import * as service from "@/modules/workbench/service/workbench.service.js";
import { created, ok } from "./workbench.controller.helpers.js";

async function getOverview(req, res, next) {
  try {
    return ok(res, "Workbench overview retrieved successfully", await service.getOverview(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function listBranches(req, res, next) {
  try {
    return ok(res, "Branches retrieved successfully", await service.listBranches(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function listWarehouses(req, res, next) {
  try {
    return ok(res, "Warehouses retrieved successfully", await service.listWarehouses(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function listInventory(req, res, next) {
  try {
    return ok(res, "Inventory retrieved successfully", await service.listInventory(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function listInventoryHistory(req, res, next) {
  try {
    return ok(res, "Inventory history retrieved successfully", await service.listInventoryHistory(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function listLowStockAlerts(req, res, next) {
  try {
    return ok(res, "Low stock alerts retrieved successfully", await service.listLowStockAlerts(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

export {
  getOverview,
  listBranches,
  listWarehouses,
  listInventory,
  listInventoryHistory,
  listLowStockAlerts,
};
