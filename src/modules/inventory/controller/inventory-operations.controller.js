import * as service from "@/modules/inventory/service/inventory-operations.service.js";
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

function listWarehouses(req, res, next) {
  return send(res, next, 200, "Warehouses retrieved successfully", () =>
    service.listWarehouses(req.user.id));
}
function listInventory(req, res, next) {
  return send(res, next, 200, "Inventory retrieved successfully", () =>
    service.listInventory(req.user.id, req.validated));
}
function listInventoryHistory(req, res, next) {
  return send(res, next, 200, "Inventory history retrieved successfully", () =>
    service.listInventoryHistory(req.user.id, req.validated));
}
function listLowStockAlerts(req, res, next) {
  return send(res, next, 200, "Low stock alerts retrieved successfully", () =>
    service.listLowStockAlerts(req.user.id, req.validated));
}
function listInventoryAllocations(req, res, next) {
  return send(res, next, 200, "Inventory allocations retrieved successfully", () =>
    service.listInventoryAllocations(req.user.id, req.query));
}
function actOnInventoryAllocation(req, res, next) {
  return send(res, next, 200, "Inventory allocation updated successfully", () =>
    service.actOnInventoryAllocation(
      req.user.id,
      req.params.id,
      req.validated,
    ));
}
function listImportReceipts(req, res, next) {
  return send(res, next, 200, "Import receipts retrieved successfully", () =>
    service.listImportReceipts(req.user.id));
}
function listStocktakings(req, res, next) {
  return send(res, next, 200, "Stocktakings retrieved successfully", () =>
    service.listStocktakings(req.user.id, req.validated));
}
function getStocktaking(req, res, next) {
  return send(res, next, 200, "Stocktaking retrieved successfully", () =>
    service.getStocktaking(req.user.id, req.params.id));
}
function listStocktakingItems(req, res, next) {
  return send(res, next, 200, "Stocktaking items retrieved successfully", () =>
    service.listStocktakingItems(req.user.id, req.params.id, req.validated));
}
function createStocktaking(req, res, next) {
  return send(res, next, 201, "Stocktaking created successfully", () =>
    service.createStocktaking(req.user.id, req.validated));
}
function saveStocktakingItems(req, res, next) {
  return send(res, next, 200, "Stocktaking items saved successfully", () =>
    service.saveStocktakingItems(req.user.id, req.params.id, req.validated));
}
function updateStocktakingStatus(req, res, next) {
  return send(res, next, 200, "Stocktaking status updated successfully", () =>
    service.updateStocktakingStatus(
      req.user.id,
      req.params.id,
      req.validated,
    ));
}
function listFaultyProducts(req, res, next) {
  return send(res, next, 200, "Faulty products retrieved successfully", () =>
    service.listFaultyProducts(req.user.id, req.validated));
}
function createFaultyProduct(req, res, next) {
  return send(res, next, 201, "Faulty product created successfully", () =>
    service.createFaultyProduct(req.user.id, req.validated));
}
function updateFaultyStatus(req, res, next) {
  return send(res, next, 200, "Faulty product status updated successfully", () =>
    service.updateFaultyProductStatus(
      req.user.id,
      req.params.id,
      req.validated,
    ));
}
function escalateFaultyProductToBod(req, res, next) {
  return send(res, next, 200, "Faulty product escalated to BOD successfully", () =>
    service.escalateFaultyProductToBod(
      req.user.id,
      req.validated,
    ));
}
function listStocktakingDiscrepancies(req, res, next) {
  return send(res, next, 200, "Stocktaking discrepancies retrieved successfully", () =>
    service.listStocktakingDiscrepancies(req.user.id));
}
function reportStocktakingDiscrepancy(req, res, next) {
  return send(res, next, 200, "Stocktaking discrepancy reported successfully", () =>
    service.reportStocktakingDiscrepancy(
      req.user.id,
      req.params.id,
      req.validated,
    ));
}
function reviewStocktakingDiscrepancy(req, res, next) {
  return send(res, next, 200, "Stocktaking discrepancy reviewed successfully", () =>
    service.reviewStocktakingItem(
      req.user.id,
      req.params.id,
      req.validated,
    ));
}
function listWarehousePickRequests(req, res, next) {
  return send(res, next, 200, "Warehouse pick requests retrieved successfully", () =>
    service.listWarehousePickRequests(req.user.id));
}
function completeWarehousePickRequest(req, res, next) {
  return send(res, next, 200, "Warehouse pick request completed successfully", () =>
    service.completeWarehousePickRequest(
      req.user.id,
      req.params.type,
      req.params.id,
      req.validated,
    ));
}
function uploadInventoryEvidenceImage(req, res, next) {
  return send(res, next, 201, "Inventory evidence image uploaded successfully", () =>
    service.uploadInventoryEvidenceImage(req.user.id, req.file));
}
function rejectWarehousePickRequest(req, res, next) {
  return send(res, next, 200, "Warehouse pick request rejected successfully", () =>
    service.rejectWarehousePickRequest(
      req.user.id,
      req.params.type,
      req.params.id,
      req.validated,
    ));
}

export {
  actOnInventoryAllocation,
  completeWarehousePickRequest,
  createFaultyProduct,
  createStocktaking,
  escalateFaultyProductToBod,
  getStocktaking,
  listFaultyProducts,
  listImportReceipts,
  listInventory,
  listInventoryAllocations,
  listInventoryHistory,
  listLowStockAlerts,
  listStocktakingDiscrepancies,
  listStocktakingItems,
  listStocktakings,
  listWarehousePickRequests,
  listWarehouses,
  rejectWarehousePickRequest,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
  saveStocktakingItems,
  uploadInventoryEvidenceImage,
  updateFaultyStatus,
  updateStocktakingStatus,
};
