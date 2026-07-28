import express from "express";
import * as controller from "@/modules/workbench/controller/workbench.controller.js";
import * as validation from "@/modules/workbench/validation/workbench.validation.js";
import { authMiddleware, requireAnyPermission, requirePermission, validate } from "@/middleware/index.js";

const router = express.Router();
const canAny = (...permissions) => requireAnyPermission(...permissions);
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

router.get(
  "/overview",
  canAny("inventory.read", "analytics.read", "pos.sale.create", "repair.read", "user.read", "branch.read", "customer.read"),
  controller.getOverview,
);
router.get("/branches", canAny("inventory.read", "pos.sale.create", "repair.read", "user.read", "analytics.read", "branch.read", "customer.read"), controller.listBranches);
router.get(
  "/notifications",
  canAny("inventory.read", "pos.sale.create", "repair.read", "user.read", "analytics.read", "branch.read", "customer.read"),
  controller.listNotifications,
);
router.patch(
  "/notifications/read-all",
  canAny("inventory.read", "pos.sale.create", "repair.read", "user.read", "analytics.read", "branch.read", "customer.read"),
  controller.markAllNotificationsRead,
);
router.patch(
  "/notifications/:id/read",
  canAny("inventory.read", "pos.sale.create", "repair.read", "user.read", "analytics.read", "branch.read", "customer.read"),
  controller.markNotificationRead,
);
router.post(
  "/transfers/:id/discrepancies/:discrepancyId/resolve",
  canAll("workflow.approve"),
  validate(validation.transferDiscrepancyResolutionSchema),
  controller.resolveTransferDiscrepancy,
);
router.get("/inventory-allocations", canAll("inventory.read"), controller.listInventoryAllocations);
router.post("/inventory-allocations/:id/action", canAll("transfer.update"), validate(validation.allocationActionSchema), controller.actOnInventoryAllocation);
router.get("/warehouses", canAny("inventory.read", "stocktake.read"), controller.listWarehouses);
router.get(
  "/inventory",
  canAny("inventory.read", "pos.sale.create"),
  validate(validation.inventoryQuerySchema, "query"),
  controller.listInventory,
);
router.get(
  "/inventory-history",
  canAny("inventory.read", "inventory.outbound.create", "inventory.inbound.create"),
  validate(validation.inventoryHistoryQuerySchema, "query"),
  controller.listInventoryHistory,
);
router.get(
  "/inventory-alerts/low-stock",
  canAny("inventory.read", "analytics.read"),
  validate(validation.lowStockQuerySchema, "query"),
  controller.listLowStockAlerts,
);
router.get("/transfers", canAll("inventory.read"), validate(validation.statusFilterSchema, "query"), controller.listTransfers);
router.get("/transfers/:id", canAny("inventory.read", "transfer.read"), controller.getTransferDetail);
router.get("/transfers/:id/receiver-options", canAll("workflow.approve"), controller.listTransferReceiverOptions);
router.patch(
  "/transfers/:id/assign-receiver",
  canAll("workflow.approve"),
  validate(validation.transferReceiverAssignmentSchema),
  controller.assignTransferReceiver,
);
router.post("/transfers", canAny("inventory.outbound.create", "workflow.approve"), validate(validation.transferCreateSchema), controller.createTransfer);
router.patch(
  "/transfers/:id/status",
  canAny("workflow.approve", "transfer.update"),
  validate(validation.transferStatusUpdateSchema),
  controller.updateTransferStatus,
);
router.get("/import-receipts", canAny("inventory.inbound.create", "workflow.approve"), controller.listImportReceipts);
router.get("/stocktakings", canAny("stocktake.read", "workflow.approve"), validate(validation.statusFilterSchema, "query"), controller.listStocktakings);
router.post(
  "/stocktakings",
  canAll("stocktake.create"),
  validate(validation.stocktakingCreateSchema),
  controller.createStocktaking,
);
router.patch(
  "/stocktakings/:id/status",
  canAny("stocktake.create", "workflow.approve"),
  validate(validation.stocktakingStatusUpdateSchema),
  controller.updateStocktakingStatus,
);
router.get("/faulty-products", canAny("repair.read", "workflow.approve"), validate(validation.statusFilterSchema, "query"), controller.listFaultyProducts);
router.post("/faulty-products", canAll("repair.create"), validate(validation.faultyCreateSchema), controller.createFaultyProduct);
router.patch(
  "/faulty-products/:id/status",
  canAny("repair.update", "workflow.approve", "after_sales.receive"),
  validate(validation.faultyStatusUpdateSchema),
  controller.updateFaultyStatus,
);
router.post(
  "/faulty-products/escalations",
  canAll("workflow.approve"),
  validate(validation.faultyEscalationSchema),
  controller.escalateFaultyProductToBod,
);
router.get(
  "/pos-orders",
  canAny("pos.sale.read", "pos.sale.create", "analytics.read", "user.read"),
  validate(validation.statusFilterSchema, "query"),
  controller.listPosOrders,
);
router.post("/pos-sales", canAll("pos.sale.create"), validate(validation.posSaleCreateSchema), controller.createPosSale);
router.patch(
  "/pos-orders/:id/status",
  canAny("pos.sale.create", "pos.sale.read"),
  validate(validation.posOrderStatusUpdateSchema),
  controller.updatePosOrderStatus,
);
router.post(
  "/pos-orders/:id/cancel",
  canAny("pos.sale.create", "pos.sale.read"),
  validate(validation.posOrderCancelSchema),
  controller.cancelPosOrder,
);
router.get(
  "/warehouse-pick-requests",
  canAny("inventory.read", "inventory.outbound.create"),
  controller.listWarehousePickRequests,
);
router.patch(
  "/warehouse-pick-requests/:type/:id/complete",
  canAll("inventory.outbound.create"),
  controller.completeWarehousePickRequest,
);
router.patch(
  "/warehouse-pick-requests/:type/:id/reject",
  canAll("inventory.outbound.create"),
  validate(validation.warehousePickRejectionSchema),
  controller.rejectWarehousePickRequest,
);
router.get(
  "/online-orders",
  canAny("online_order.read", "analytics.read"),
  validate(validation.statusFilterSchema, "query"),
  controller.listOnlineOrders,
);
router.patch(
  "/online-orders/:id/status",
  canAll("online_order.update"),
  validate(validation.onlineOrderStatusUpdateSchema),
  controller.updateOnlineOrderStatus,
);
router.patch(
  "/online-orders/:id/details",
  canAll("online_order.update"),
  validate(validation.onlineOrderDetailUpdateSchema),
  controller.updateOnlineOrderDetails,
);
router.get("/customers", canAll("customer.read"), validate(validation.customerQuerySchema, "query"), controller.listCustomers);
router.post("/customers", canAll("customer.update"), validate(validation.customerCreateSchema), controller.createCustomer);
router.patch("/customers/:id", canAll("customer.update"), validate(validation.customerUpdateSchema), controller.updateCustomer);
router.get("/customers/:id/history", canAll("customer.read"), controller.getCustomerCareHistory);
router.get(
  "/customer-tickets",
  canAny("customer.read", "repair.read", "workflow.approve"),
  validate(validation.statusFilterSchema, "query"),
  controller.listCustomerTickets,
);
router.post(
  "/customer-tickets",
  canAny("customer.read", "repair.create"),
  validate(validation.customerTicketCreateSchema),
  controller.createCustomerTicket,
);
router.patch(
  "/customer-tickets/:id/status",
  canAny("customer.read", "repair.update", "workflow.approve"),
  validate(validation.customerTicketStatusUpdateSchema),
  controller.updateCustomerTicketStatus,
);
router.get(
  "/procurement-requests",
  canAny("inventory.read", "inventory.inbound.create", "workflow.approve"),
  validate(validation.statusFilterSchema, "query"),
  controller.listProcurementRequests,
);
router.get(
  "/procurement-requests/:id",
  canAny("procurement.read", "inventory.read", "workflow.approve"),
  controller.getProcurementRequestDetail,
);
router.post(
  "/procurement-requests",
  canAny("inventory.inbound.create", "inventory.outbound.create", "workflow.approve"),
  validate(validation.procurementCreateSchema),
  controller.createProcurementRequest,
);
router.get(
  "/stocktaking-discrepancies",
  canAny("stocktake.read", "analytics.read", "workflow.approve"),
  controller.listStocktakingDiscrepancies,
);
router.post(
  "/stocktakings/:id/discrepancy-report",
  canAny("stocktake.create", "stocktake.update"),
  validate(validation.stocktakingDiscrepancyReportSchema),
  controller.reportStocktakingDiscrepancy,
);
router.patch(
  "/stocktakings/:id/discrepancy-review",
  canAny("workflow.approve", "analytics.read"),
  validate(validation.stocktakingDiscrepancyReviewSchema),
  controller.reviewStocktakingDiscrepancy,
);
router.get(
  "/reports/staff-sales",
  canAny("analytics.read", "user.read", "workflow.approve"),
  validate(validation.staffSalesQuerySchema, "query"),
  controller.getStaffSalesReport,
);
router.get(
  "/reports/branch-performance",
  canAny("analytics.read", "workflow.approve"),
  validate(validation.branchPerformanceQuerySchema, "query"),
  controller.getBranchPerformanceReport,
);
router.get(
  "/reports/slow-moving-inventory",
  canAny("inventory.read", "analytics.read", "workflow.approve"),
  validate(validation.slowMovingInventoryQuerySchema, "query"),
  controller.getSlowMovingInventoryReport,
);
router.get(
  "/reports/faulty-products",
  canAny("repair.read", "analytics.read", "workflow.approve"),
  controller.getFaultyProductAnalytics,
);
router.get(
  "/approval-history/procurement",
  canAny("procurement.read", "workflow.approve", "analytics.read"),
  validate(validation.approvalHistoryQuerySchema, "query"),
  controller.listProcurementApprovalHistory,
);
router.get(
  "/approval-history/faulty-products",
  canAny("repair.read", "workflow.approve", "analytics.read"),
  validate(validation.approvalHistoryQuerySchema, "query"),
  controller.listFaultyProductDecisionHistory,
);
router.patch(
  "/procurement-requests/:id/status",
  canAny("workflow.approve", "inventory.inbound.create"),
  validate(validation.procurementStatusUpdateSchema),
  controller.updateProcurementRequestStatus,
);
router.get(
  "/procurement-requests/:id/source-options",
  canAny("workflow.approve"),
  controller.getProcurementSourcingOptions,
);
router.post(
  "/procurement-requests/:id/internal-transfer",
  canAny("workflow.approve"),
  validate(validation.procurementInternalTransferSchema),
  controller.createProcurementInternalTransfer,
);
router.get("/pos-orders/:id/invoice", canAny("pos.sale.read", "pos.sale.create", "analytics.read"), controller.getPosOrderInvoice);
router.get(
  "/pos-orders/:id/invoice-export",
  canAny("pos.sale.read", "pos.sale.create", "analytics.read"),
  validate(validation.invoiceExportQuerySchema, "query"),
  controller.exportPosOrderInvoice,
);
router.get(
  "/bod-summary",
  canAny("partner.read", "marketing.campaign.read", "marketing.lead.read", "contract.read", "analytics.read"),
  controller.getBodSummary,
);
router.post(
  "/branch-reports/send",
  canAny("workflow.approve", "analytics.read"),
  validate(validation.branchReportSendSchema),
  controller.sendBranchReport,
);

export default router;
