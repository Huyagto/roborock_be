import express from "express";
import {
  authMiddleware,
  requireAnyPermission,
  validate,
} from "@/middleware/index.js";
import * as controller from "@/modules/procurement/controller/procurement-operations.controller.js";
import { procurementOperations } from "@/modules/procurement/contract/procurement-operations.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();
const canAny = (...permissions) =>
  requireAnyPermission(...permissions);

router.use(authMiddleware);

registerOperationRoute(
  router,
  procurementOperations.requests.list,
  canAny(
    "inventory.read",
    "inventory.inbound.create",
    "workflow.approve",
  ),
  validate(
    procurementOperations.requests.list.request.query,
    "query",
  ),
  controller.listProcurementRequests,
);
registerOperationRoute(
  router,
  procurementOperations.requests.getById,
  canAny(
    "procurement.read",
    "inventory.read",
    "workflow.approve",
  ),
  controller.getProcurementRequestDetail,
);
registerOperationRoute(
  router,
  procurementOperations.requests.create,
  canAny(
    "inventory.inbound.create",
    "inventory.outbound.create",
    "workflow.approve",
  ),
  validate(procurementOperations.requests.create.request.body),
  controller.createProcurementRequest,
);
registerOperationRoute(
  router,
  procurementOperations.approvalHistory.list,
  canAny(
    "procurement.read",
    "workflow.approve",
    "analytics.read",
  ),
  validate(
    procurementOperations.approvalHistory.list.request.query,
    "query",
  ),
  controller.listProcurementApprovalHistory,
);
registerOperationRoute(
  router,
  procurementOperations.requests.updateStatus,
  canAny("workflow.approve", "inventory.inbound.create"),
  validate(
    procurementOperations.requests.updateStatus.request.body,
  ),
  controller.updateProcurementRequestStatus,
);
registerOperationRoute(
  router,
  procurementOperations.requests.sourceOptions,
  canAny("workflow.approve"),
  controller.getProcurementSourcingOptions,
);
registerOperationRoute(
  router,
  procurementOperations.requests.createInternalTransfer,
  canAny("workflow.approve"),
  validate(
    procurementOperations.requests.createInternalTransfer
      .request.body,
  ),
  controller.createProcurementInternalTransfer,
);

export default router;
