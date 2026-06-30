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
router.get("/transfers", canAll("inventory.read"), validate(validation.statusFilterSchema, "query"), controller.listTransfers);
router.post("/transfers", canAll("inventory.outbound.create"), validate(validation.transferCreateSchema), controller.createTransfer);
router.patch(
  "/transfers/:id/status",
  canAll("workflow.approve"),
  validate(validation.transferStatusUpdateSchema),
  controller.updateTransferStatus,
);
router.get("/import-receipts", canAll("inventory.inbound.create"), controller.listImportReceipts);
router.post(
  "/import-receipts",
  canAll("inventory.inbound.create"),
  validate(validation.importReceiptCreateSchema),
  controller.createImportReceipt,
);
router.get("/stocktakings", canAll("stocktake.read"), validate(validation.statusFilterSchema, "query"), controller.listStocktakings);
router.post(
  "/stocktakings",
  canAll("stocktake.create"),
  validate(validation.stocktakingCreateSchema),
  controller.createStocktaking,
);
router.get("/faulty-products", canAll("repair.read"), validate(validation.statusFilterSchema, "query"), controller.listFaultyProducts);
router.post("/faulty-products", canAll("repair.create"), validate(validation.faultyCreateSchema), controller.createFaultyProduct);
router.patch(
  "/faulty-products/:id/status",
  canAll("repair.update"),
  validate(validation.faultyStatusUpdateSchema),
  controller.updateFaultyStatus,
);
router.get(
  "/shifts",
  canAny("pos.sale.create", "analytics.read", "user.read"),
  validate(validation.statusFilterSchema, "query"),
  controller.listShifts,
);
router.post("/shifts/open", canAll("pos.sale.create"), validate(validation.shiftOpenSchema), controller.openShift);
router.patch("/shifts/:id/close", canAll("pos.sale.create"), controller.closeShift);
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
router.get("/customers", canAll("customer.read"), validate(validation.customerQuerySchema, "query"), controller.listCustomers);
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
  canAny("inventory.inbound.create", "inventory.outbound.create"),
  validate(validation.procurementCreateSchema),
  controller.createProcurementRequest,
);
router.patch(
  "/procurement-requests/:id/status",
  canAny("workflow.approve", "inventory.inbound.create"),
  validate(validation.procurementStatusUpdateSchema),
  controller.updateProcurementRequestStatus,
);
router.get(
  "/bdo-summary",
  canAny("partner.read", "marketing.campaign.read", "marketing.lead.read", "contract.read", "analytics.read"),
  controller.getBdoSummary,
);

export default router;
