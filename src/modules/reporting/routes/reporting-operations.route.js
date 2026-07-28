import express from "express";
import {
  authMiddleware,
  requireAnyPermission,
  validate,
} from "@/middleware/index.js";
import * as controller from "@/modules/reporting/controller/reporting-operations.controller.js";
import { reportingOperations } from "@/modules/reporting/contract/reporting-operations.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();
const canAny = (...permissions) => requireAnyPermission(...permissions);

router.use(authMiddleware);

registerOperationRoute(
  router,
  reportingOperations.staffSales,
  canAny("analytics.read", "user.read", "workflow.approve"),
  validate(reportingOperations.staffSales.request.query, "query"),
  controller.getStaffSalesReport,
);

registerOperationRoute(
  router,
  reportingOperations.branchPerformance,
  canAny("analytics.read", "workflow.approve"),
  validate(reportingOperations.branchPerformance.request.query, "query"),
  controller.getBranchPerformanceReport,
);

registerOperationRoute(
  router,
  reportingOperations.slowMovingInventory,
  canAny("inventory.read", "analytics.read", "workflow.approve"),
  validate(reportingOperations.slowMovingInventory.request.query, "query"),
  controller.getSlowMovingInventoryReport,
);

registerOperationRoute(
  router,
  reportingOperations.faultyProducts,
  canAny("repair.read", "analytics.read", "workflow.approve"),
  controller.getFaultyProductAnalytics,
);

registerOperationRoute(
  router,
  reportingOperations.faultyProductDecisionHistory,
  canAny("repair.read", "workflow.approve", "analytics.read"),
  validate(
    reportingOperations.faultyProductDecisionHistory.request.query,
    "query",
  ),
  controller.listFaultyProductDecisionHistory,
);

registerOperationRoute(
  router,
  reportingOperations.bodSummary,
  canAny(
    "partner.read",
    "marketing.campaign.read",
    "marketing.lead.read",
    "contract.read",
    "analytics.read",
  ),
  controller.getBodSummary,
);

registerOperationRoute(
  router,
  reportingOperations.branchReportsSend,
  canAny("workflow.approve", "analytics.read"),
  validate(reportingOperations.branchReportsSend.request.body, "body"),
  controller.sendBranchReport,
);

export default router;
