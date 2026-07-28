import express from "express";
import {
  authMiddleware,
  requireAnyPermission,
  requirePermission,
  validate,
} from "@/middleware/index.js";
import * as controller from "@/modules/transfers/controller/transfers-operations.controller.js";
import { transfersOperations } from "@/modules/transfers/contract/transfers-operations.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();
const canAny = (...permissions) =>
  requireAnyPermission(...permissions);
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

registerOperationRoute(
  router,
  transfersOperations.list,
  canAll("inventory.read"),
  validate(transfersOperations.list.request.query, "query"),
  controller.listTransfers,
);
registerOperationRoute(
  router,
  transfersOperations.getById,
  canAny("inventory.read", "transfer.read"),
  controller.getTransferDetail,
);
registerOperationRoute(
  router,
  transfersOperations.receiverOptions.list,
  canAll("workflow.approve"),
  controller.listTransferReceiverOptions,
);
registerOperationRoute(
  router,
  transfersOperations.receiver.assign,
  canAll("workflow.approve"),
  validate(transfersOperations.receiver.assign.request.body),
  controller.assignTransferReceiver,
);
registerOperationRoute(
  router,
  transfersOperations.create,
  canAny("inventory.outbound.create", "workflow.approve"),
  validate(transfersOperations.create.request.body),
  controller.createTransfer,
);
registerOperationRoute(
  router,
  transfersOperations.updateStatus,
  canAny("workflow.approve", "transfer.update"),
  validate(transfersOperations.updateStatus.request.body),
  controller.updateTransferStatus,
);
registerOperationRoute(
  router,
  transfersOperations.discrepancies.resolve,
  canAll("workflow.approve"),
  validate(
    transfersOperations.discrepancies.resolve.request.body,
  ),
  controller.resolveTransferDiscrepancy,
);

export default router;
