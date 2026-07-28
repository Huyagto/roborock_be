import assert from "node:assert/strict";
import test from "node:test";
import workbenchRouter from "../src/modules/workbench-core/routes/workbench-core.route.js";

const OWNERS = Object.freeze([
  "workbench-core",
  "inventory",
  "transfers",
  "procurement",
  "pos",
  "customer-care",
  "reporting",
]);

function characterizedRoute({
  owner,
  method,
  routePath,
  permissionMode,
  permissions,
  validation,
  validationSource = "body",
  controller,
}) {
  const handlers = [
    `permission:${permissionMode}:${permissions.join("|")}`,
  ];
  if (validation) {
    handlers.push(`validate:${validation}:${validationSource}`);
  }
  handlers.push(`controller:${controller}`);

  return Object.freeze({
    owner,
    method,
    path: routePath,
    handlers: Object.freeze(handlers),
    controller,
    validation,
  });
}

function any(
  owner,
  method,
  routePath,
  permissions,
  controller,
  validation,
  validationSource,
) {
  return characterizedRoute({
    owner,
    method,
    routePath,
    permissionMode: "any",
    permissions,
    validation,
    validationSource,
    controller,
  });
}

function all(
  owner,
  method,
  routePath,
  permissions,
  controller,
  validation,
  validationSource,
) {
  return characterizedRoute({
    owner,
    method,
    routePath,
    permissionMode: "all",
    permissions,
    validation,
    validationSource,
    controller,
  });
}

const EXPECTED_ROUTES = Object.freeze([
  any(
    "workbench-core",
    "get",
    "/overview",
    [
      "inventory.read",
      "analytics.read",
      "pos.sale.create",
      "repair.read",
      "user.read",
      "branch.read",
      "customer.read",
    ],
    "getOverview",
  ),
  any(
    "workbench-core",
    "get",
    "/branches",
    [
      "inventory.read",
      "pos.sale.create",
      "repair.read",
      "user.read",
      "analytics.read",
      "branch.read",
      "customer.read",
    ],
    "listBranches",
  ),
  any(
    "workbench-core",
    "get",
    "/notifications",
    [
      "inventory.read",
      "pos.sale.create",
      "repair.read",
      "user.read",
      "analytics.read",
      "branch.read",
      "customer.read",
    ],
    "listNotifications",
  ),
  any(
    "workbench-core",
    "patch",
    "/notifications/read-all",
    [
      "inventory.read",
      "pos.sale.create",
      "repair.read",
      "user.read",
      "analytics.read",
      "branch.read",
      "customer.read",
    ],
    "markAllNotificationsRead",
  ),
  any(
    "workbench-core",
    "patch",
    "/notifications/:id/read",
    [
      "inventory.read",
      "pos.sale.create",
      "repair.read",
      "user.read",
      "analytics.read",
      "branch.read",
      "customer.read",
    ],
    "markNotificationRead",
  ),
  all(
    "transfers",
    "post",
    "/transfers/:id/discrepancies/:discrepancyId/resolve",
    ["workflow.approve"],
    "resolveTransferDiscrepancy",
    "transferDiscrepancyResolutionSchema",
  ),
  all(
    "inventory",
    "get",
    "/inventory-allocations",
    ["inventory.read"],
    "listInventoryAllocations",
  ),
  all(
    "inventory",
    "post",
    "/inventory-allocations/:id/action",
    ["transfer.update"],
    "actOnInventoryAllocation",
    "allocationActionSchema",
  ),
  any(
    "inventory",
    "get",
    "/warehouses",
    ["inventory.read", "stocktake.read"],
    "listWarehouses",
  ),
  any(
    "inventory",
    "get",
    "/inventory",
    ["inventory.read", "pos.sale.create"],
    "listInventory",
    "inventoryQuerySchema",
    "query",
  ),
  any(
    "inventory",
    "get",
    "/inventory-history",
    [
      "inventory.read",
      "inventory.outbound.create",
      "inventory.inbound.create",
    ],
    "listInventoryHistory",
    "inventoryHistoryQuerySchema",
    "query",
  ),
  any(
    "inventory",
    "get",
    "/inventory-alerts/low-stock",
    ["inventory.read", "analytics.read"],
    "listLowStockAlerts",
    "lowStockQuerySchema",
    "query",
  ),
  all(
    "transfers",
    "get",
    "/transfers",
    ["inventory.read"],
    "listTransfers",
    "statusFilterSchema",
    "query",
  ),
  any(
    "transfers",
    "get",
    "/transfers/:id",
    ["inventory.read", "transfer.read"],
    "getTransferDetail",
  ),
  all(
    "transfers",
    "get",
    "/transfers/:id/receiver-options",
    ["workflow.approve"],
    "listTransferReceiverOptions",
  ),
  all(
    "transfers",
    "patch",
    "/transfers/:id/assign-receiver",
    ["workflow.approve"],
    "assignTransferReceiver",
    "transferReceiverAssignmentSchema",
  ),
  any(
    "transfers",
    "post",
    "/transfers",
    ["inventory.outbound.create", "workflow.approve"],
    "createTransfer",
    "transferCreateSchema",
  ),
  any(
    "transfers",
    "patch",
    "/transfers/:id/status",
    ["workflow.approve", "transfer.update"],
    "updateTransferStatus",
    "transferStatusUpdateSchema",
  ),
  any(
    "inventory",
    "get",
    "/import-receipts",
    ["inventory.inbound.create", "workflow.approve"],
    "listImportReceipts",
  ),
  any(
    "inventory",
    "get",
    "/stocktakings",
    ["stocktake.read", "workflow.approve"],
    "listStocktakings",
    "statusFilterSchema",
    "query",
  ),
  all(
    "inventory",
    "post",
    "/stocktakings",
    ["stocktake.create"],
    "createStocktaking",
    "stocktakingCreateSchema",
  ),
  any(
    "inventory",
    "patch",
    "/stocktakings/:id/status",
    ["stocktake.create", "workflow.approve"],
    "updateStocktakingStatus",
    "stocktakingStatusUpdateSchema",
  ),
  any(
    "inventory",
    "get",
    "/faulty-products",
    ["repair.read", "workflow.approve"],
    "listFaultyProducts",
    "statusFilterSchema",
    "query",
  ),
  all(
    "inventory",
    "post",
    "/faulty-products",
    ["repair.create"],
    "createFaultyProduct",
    "faultyCreateSchema",
  ),
  any(
    "inventory",
    "patch",
    "/faulty-products/:id/status",
    ["repair.update", "workflow.approve", "after_sales.receive"],
    "updateFaultyStatus",
    "faultyStatusUpdateSchema",
  ),
  all(
    "inventory",
    "post",
    "/faulty-products/escalations",
    ["workflow.approve"],
    "escalateFaultyProductToBod",
    "faultyEscalationSchema",
  ),
  any(
    "pos",
    "get",
    "/pos-orders",
    ["pos.sale.read", "pos.sale.create", "analytics.read", "user.read"],
    "listPosOrders",
    "statusFilterSchema",
    "query",
  ),
  all(
    "pos",
    "post",
    "/pos-sales",
    ["pos.sale.create"],
    "createPosSale",
    "posSaleCreateSchema",
  ),
  any(
    "pos",
    "patch",
    "/pos-orders/:id/status",
    ["pos.sale.create", "pos.sale.read"],
    "updatePosOrderStatus",
    "posOrderStatusUpdateSchema",
  ),
  any(
    "pos",
    "post",
    "/pos-orders/:id/cancel",
    ["pos.sale.create", "pos.sale.read"],
    "cancelPosOrder",
    "posOrderCancelSchema",
  ),
  any(
    "inventory",
    "get",
    "/warehouse-pick-requests",
    ["inventory.read", "inventory.outbound.create"],
    "listWarehousePickRequests",
  ),
  all(
    "inventory",
    "patch",
    "/warehouse-pick-requests/:type/:id/complete",
    ["inventory.outbound.create"],
    "completeWarehousePickRequest",
  ),
  all(
    "inventory",
    "patch",
    "/warehouse-pick-requests/:type/:id/reject",
    ["inventory.outbound.create"],
    "rejectWarehousePickRequest",
    "warehousePickRejectionSchema",
  ),
  any(
    "customer-care",
    "get",
    "/online-orders",
    ["online_order.read", "analytics.read"],
    "listOnlineOrders",
    "statusFilterSchema",
    "query",
  ),
  all(
    "customer-care",
    "patch",
    "/online-orders/:id/status",
    ["online_order.update"],
    "updateOnlineOrderStatus",
    "onlineOrderStatusUpdateSchema",
  ),
  all(
    "customer-care",
    "patch",
    "/online-orders/:id/details",
    ["online_order.update"],
    "updateOnlineOrderDetails",
    "onlineOrderDetailUpdateSchema",
  ),
  all(
    "customer-care",
    "get",
    "/customers",
    ["customer.read"],
    "listCustomers",
    "customerQuerySchema",
    "query",
  ),
  all(
    "customer-care",
    "post",
    "/customers",
    ["customer.update"],
    "createCustomer",
    "customerCreateSchema",
  ),
  all(
    "customer-care",
    "patch",
    "/customers/:id",
    ["customer.update"],
    "updateCustomer",
    "customerUpdateSchema",
  ),
  all(
    "customer-care",
    "get",
    "/customers/:id/history",
    ["customer.read"],
    "getCustomerCareHistory",
  ),
  any(
    "customer-care",
    "get",
    "/customer-tickets",
    ["customer.read", "repair.read", "workflow.approve"],
    "listCustomerTickets",
    "statusFilterSchema",
    "query",
  ),
  any(
    "customer-care",
    "post",
    "/customer-tickets",
    ["customer.read", "repair.create"],
    "createCustomerTicket",
    "customerTicketCreateSchema",
  ),
  any(
    "customer-care",
    "patch",
    "/customer-tickets/:id/status",
    ["customer.read", "repair.update", "workflow.approve"],
    "updateCustomerTicketStatus",
    "customerTicketStatusUpdateSchema",
  ),
  any(
    "procurement",
    "get",
    "/procurement-requests",
    ["inventory.read", "inventory.inbound.create", "workflow.approve"],
    "listProcurementRequests",
    "statusFilterSchema",
    "query",
  ),
  any(
    "procurement",
    "get",
    "/procurement-requests/:id",
    ["procurement.read", "inventory.read", "workflow.approve"],
    "getProcurementRequestDetail",
  ),
  any(
    "procurement",
    "post",
    "/procurement-requests",
    [
      "inventory.inbound.create",
      "inventory.outbound.create",
      "workflow.approve",
    ],
    "createProcurementRequest",
    "procurementCreateSchema",
  ),
  any(
    "inventory",
    "get",
    "/stocktaking-discrepancies",
    ["stocktake.read", "analytics.read", "workflow.approve"],
    "listStocktakingDiscrepancies",
  ),
  any(
    "inventory",
    "post",
    "/stocktakings/:id/discrepancy-report",
    ["stocktake.create", "stocktake.update"],
    "reportStocktakingDiscrepancy",
    "stocktakingDiscrepancyReportSchema",
  ),
  any(
    "inventory",
    "patch",
    "/stocktakings/:id/discrepancy-review",
    ["workflow.approve", "analytics.read"],
    "reviewStocktakingDiscrepancy",
    "stocktakingDiscrepancyReviewSchema",
  ),
  any(
    "reporting",
    "get",
    "/reports/staff-sales",
    ["analytics.read", "user.read", "workflow.approve"],
    "getStaffSalesReport",
    "staffSalesQuerySchema",
    "query",
  ),
  any(
    "reporting",
    "get",
    "/reports/branch-performance",
    ["analytics.read", "workflow.approve"],
    "getBranchPerformanceReport",
    "branchPerformanceQuerySchema",
    "query",
  ),
  any(
    "reporting",
    "get",
    "/reports/slow-moving-inventory",
    ["inventory.read", "analytics.read", "workflow.approve"],
    "getSlowMovingInventoryReport",
    "slowMovingInventoryQuerySchema",
    "query",
  ),
  any(
    "reporting",
    "get",
    "/reports/faulty-products",
    ["repair.read", "analytics.read", "workflow.approve"],
    "getFaultyProductAnalytics",
  ),
  any(
    "procurement",
    "get",
    "/approval-history/procurement",
    ["procurement.read", "workflow.approve", "analytics.read"],
    "listProcurementApprovalHistory",
    "approvalHistoryQuerySchema",
    "query",
  ),
  any(
    "reporting",
    "get",
    "/approval-history/faulty-products",
    ["repair.read", "workflow.approve", "analytics.read"],
    "listFaultyProductDecisionHistory",
    "approvalHistoryQuerySchema",
    "query",
  ),
  any(
    "procurement",
    "patch",
    "/procurement-requests/:id/status",
    ["workflow.approve", "inventory.inbound.create"],
    "updateProcurementRequestStatus",
    "procurementStatusUpdateSchema",
  ),
  any(
    "procurement",
    "get",
    "/procurement-requests/:id/source-options",
    ["workflow.approve"],
    "getProcurementSourcingOptions",
  ),
  any(
    "procurement",
    "post",
    "/procurement-requests/:id/internal-transfer",
    ["workflow.approve"],
    "createProcurementInternalTransfer",
    "procurementInternalTransferSchema",
  ),
  any(
    "pos",
    "get",
    "/pos-orders/:id/invoice",
    ["pos.sale.read", "pos.sale.create", "analytics.read"],
    "getPosOrderInvoice",
  ),
  any(
    "pos",
    "get",
    "/pos-orders/:id/invoice-export",
    ["pos.sale.read", "pos.sale.create", "analytics.read"],
    "exportPosOrderInvoice",
    "invoiceExportQuerySchema",
    "query",
  ),
  any(
    "reporting",
    "get",
    "/bod-summary",
    [
      "partner.read",
      "marketing.campaign.read",
      "marketing.lead.read",
      "contract.read",
      "analytics.read",
    ],
    "getBodSummary",
  ),
  any(
    "reporting",
    "post",
    "/branch-reports/send",
    ["workflow.approve", "analytics.read"],
    "sendBranchReport",
    "branchReportSendSchema",
  ),
]);

const EXPECTED_WORKBENCH_ROUTES = Object.freeze(
  EXPECTED_ROUTES.filter(
    ({ owner }) => owner === "workbench-core",
  ).map((route) => ({
    ...route,
    path: `/workbench${route.path}`,
  })),
);

test("workbench real Express stack keeps auth first and controller last", () => {
  assert.equal(
    workbenchRouter.stack.length,
    EXPECTED_WORKBENCH_ROUTES.length + 1,
  );
  assert.equal(workbenchRouter.stack[0].route, undefined);
  assert.equal(workbenchRouter.stack[0].handle.name, "authMiddleware");

  const actualRoutes = workbenchRouter.stack.slice(1).map((layer) => {
    const handlers = layer.route.stack.map(
      (routeLayer) => routeLayer.handle.name,
    );
    return {
      method: Object.keys(layer.route.methods)[0],
      path: layer.route.path,
      handlerCount: handlers.length,
      controller: handlers.at(-1),
    };
  });

  assert.deepEqual(
    actualRoutes,
    EXPECTED_WORKBENCH_ROUTES.map(({
      method,
      path: routePath,
      handlers,
      controller,
    }) => ({
      method,
      path: routePath,
      handlerCount: handlers.length,
      controller,
    })),
  );
});

test("proposed workbench ownership covers every route exactly once", () => {
  const routeKeys = EXPECTED_ROUTES.map(
    ({ method, path: routePath }) => `${method.toUpperCase()} ${routePath}`,
  );
  assert.equal(new Set(routeKeys).size, EXPECTED_ROUTES.length);
  assert.equal(EXPECTED_ROUTES.length, 62);

  const counts = Object.fromEntries(
    OWNERS.map((owner) => [
      owner,
      EXPECTED_ROUTES.filter((route) => route.owner === owner).length,
    ]),
  );
  assert.deepEqual(counts, {
    "workbench-core": 5,
    inventory: 20,
    transfers: 7,
    procurement: 7,
    pos: 6,
    "customer-care": 10,
    reporting: 7,
  });

  assert.deepEqual(
    [...new Set(EXPECTED_ROUTES.map(({ owner }) => owner))].sort(),
    [...OWNERS].sort(),
  );
});
