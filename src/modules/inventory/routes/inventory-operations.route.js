import express from "express";
import {
  authMiddleware,
  createRateLimiter,
  requireAnyPermission,
  requirePermission,
  upload,
  validate,
  validateUploadSignatures,
} from "@/middleware/index.js";
import * as controller from "@/modules/inventory/controller/inventory-operations.controller.js";
import { inventoryOperations } from "@/modules/inventory/contract/inventory-operations.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();
const canAny = (...permissions) =>
  requireAnyPermission(...permissions);
const canAll = (...permissions) => requirePermission(...permissions);
router.use(authMiddleware);

registerOperationRoute(
  router,
  inventoryOperations.evidence.uploadImage,
  canAny(
    "inventory.outbound.create",
    "inventory.inbound.create",
    "transfer.update",
    "goods_receipt.count",
    "goods_receipt.qc",
    "goods_receipt.post",
  ),
  createRateLimiter({ windowMs: 60_000, max: 20 }),
  upload.single("image"),
  validateUploadSignatures,
  controller.uploadInventoryEvidenceImage,
);

registerOperationRoute(router, inventoryOperations.allocations.list,
  canAll("inventory.read"), controller.listInventoryAllocations);
registerOperationRoute(router, inventoryOperations.allocations.act,
  canAll("transfer.update"),
  validate(inventoryOperations.allocations.act.request.body),
  controller.actOnInventoryAllocation);
registerOperationRoute(router, inventoryOperations.warehouses.list,
  canAny("inventory.read", "stocktake.read"),
  controller.listWarehouses);
registerOperationRoute(router, inventoryOperations.stock.list,
  canAny("inventory.read", "pos.sale.create"),
  validate(inventoryOperations.stock.list.request.query, "query"),
  controller.listInventory);
registerOperationRoute(router, inventoryOperations.stockHistory.list,
  canAny(
    "inventory.read",
    "inventory.outbound.create",
    "inventory.inbound.create",
  ),
  validate(inventoryOperations.stockHistory.list.request.query, "query"),
  controller.listInventoryHistory);
registerOperationRoute(router, inventoryOperations.alerts.lowStock.list,
  canAny("inventory.read", "analytics.read"),
  validate(
    inventoryOperations.alerts.lowStock.list.request.query,
    "query",
  ),
  controller.listLowStockAlerts);
registerOperationRoute(router, inventoryOperations.importReceipts.list,
  canAny("inventory.inbound.create", "workflow.approve"),
  controller.listImportReceipts);
registerOperationRoute(router, inventoryOperations.stocktakings.list,
  canAny("stocktake.read", "workflow.approve"),
  validate(inventoryOperations.stocktakings.list.request.query, "query"),
  controller.listStocktakings);
registerOperationRoute(router, inventoryOperations.stocktakings.create,
  canAll("stocktake.create"),
  validate(inventoryOperations.stocktakings.create.request.body),
  controller.createStocktaking);
registerOperationRoute(router, inventoryOperations.stocktakings.updateStatus,
  canAny("stocktake.create", "workflow.approve"),
  validate(
    inventoryOperations.stocktakings.updateStatus.request.body,
  ),
  controller.updateStocktakingStatus);
registerOperationRoute(router, inventoryOperations.faultyProducts.list,
  canAny("repair.read", "workflow.approve"),
  validate(
    inventoryOperations.faultyProducts.list.request.query,
    "query",
  ),
  controller.listFaultyProducts);
registerOperationRoute(router, inventoryOperations.faultyProducts.create,
  canAll("repair.create"),
  validate(inventoryOperations.faultyProducts.create.request.body),
  controller.createFaultyProduct);
registerOperationRoute(
  router,
  inventoryOperations.faultyProducts.updateStatus,
  canAny("repair.update", "workflow.approve", "after_sales.receive"),
  validate(
    inventoryOperations.faultyProducts.updateStatus.request.body,
  ),
  controller.updateFaultyStatus,
);
registerOperationRoute(router, inventoryOperations.faultyProducts.escalate,
  canAll("workflow.approve"),
  validate(inventoryOperations.faultyProducts.escalate.request.body),
  controller.escalateFaultyProductToBod);
registerOperationRoute(router, inventoryOperations.pickRequests.list,
  canAny("inventory.read", "inventory.outbound.create"),
  controller.listWarehousePickRequests);
registerOperationRoute(router, inventoryOperations.pickRequests.complete,
  canAll("inventory.outbound.create"),
  validate(inventoryOperations.pickRequests.complete.request.body),
  controller.completeWarehousePickRequest);
registerOperationRoute(router, inventoryOperations.pickRequests.reject,
  canAll("inventory.outbound.create"),
  validate(inventoryOperations.pickRequests.reject.request.body),
  controller.rejectWarehousePickRequest);
registerOperationRoute(
  router,
  inventoryOperations.stocktakingDiscrepancies.list,
  canAny("stocktake.read", "analytics.read", "workflow.approve"),
  controller.listStocktakingDiscrepancies,
);
registerOperationRoute(
  router,
  inventoryOperations.stocktakingDiscrepancies.report,
  canAny("stocktake.create", "stocktake.update"),
  validate(
    inventoryOperations.stocktakingDiscrepancies.report.request.body,
  ),
  controller.reportStocktakingDiscrepancy,
);
registerOperationRoute(
  router,
  inventoryOperations.stocktakingDiscrepancies.review,
  canAny("workflow.approve", "analytics.read"),
  validate(
    inventoryOperations.stocktakingDiscrepancies.review.request.body,
  ),
  controller.reviewStocktakingDiscrepancy,
);

export default router;
