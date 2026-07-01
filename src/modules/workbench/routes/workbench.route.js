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
  "/notifications/:id/read",
  canAny("inventory.read", "pos.sale.create", "repair.read", "user.read", "analytics.read", "branch.read", "customer.read"),
  controller.markNotificationRead,
);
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
router.post("/transfers", canAny("inventory.outbound.create", "workflow.approve"), validate(validation.transferCreateSchema), controller.createTransfer);
router.patch(
  "/transfers/:id/status",
  canAll("workflow.approve"),
  validate(validation.transferStatusUpdateSchema),
  controller.updateTransferStatus,
);
router.get("/import-receipts", canAny("inventory.inbound.create", "workflow.approve"), controller.listImportReceipts);
router.post(
  "/import-receipts",
  canAll("inventory.inbound.create"),
  validate(validation.importReceiptCreateSchema),
  controller.createImportReceipt,
);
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
  canAny("repair.update", "workflow.approve"),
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
  "/shifts",
  canAny("pos.sale.create", "analytics.read", "user.read"),
  validate(validation.statusFilterSchema, "query"),
  controller.listShifts,
);
router.post("/shifts/open", canAny("pos.sale.create", "user.update"), validate(validation.shiftOpenSchema), controller.openShift);
router.patch("/shifts/:id", canAny("pos.sale.create", "user.update"), validate(validation.shiftUpdateSchema), controller.updateShift);
router.patch("/shifts/:id/close", canAny("pos.sale.create", "user.update"), controller.closeShift);
router.post(
  "/shifts/:id/staffs",
  canAny("workflow.approve", "user.read"),
  validate(validation.shiftAssignStaffSchema),
  controller.assignShiftStaff,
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
router.get(
  "/online-orders",
  canAny("pos.sale.read", "customer.read", "analytics.read", "user.read"),
  validate(validation.statusFilterSchema, "query"),
  controller.listOnlineOrders,
);
router.patch(
  "/online-orders/:id/status",
  canAny("pos.sale.read", "customer.read", "workflow.approve"),
  validate(validation.onlineOrderStatusUpdateSchema),
  controller.updateOnlineOrderStatus,
);
router.patch(
  "/online-orders/:id/details",
  canAny("customer.read", "workflow.approve"),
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
