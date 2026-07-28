import express from "express";
import {
  authMiddleware,
  requireAnyPermission,
} from "@/middleware/index.js";
import * as controller from "@/modules/workbench-core/controller/workbench-core.controller.js";
import {
  workbenchCoreOperations,
} from "@/modules/workbench-core/contract/workbench-core.contract.js";
import {
  registerOperationRoute,
} from "@/shared/contracts/register-operation-route.js";

const router = express.Router();
const canAny = (...permissions) =>
  requireAnyPermission(...permissions);

const commonPermissions = [
  "inventory.read",
  "pos.sale.create",
  "repair.read",
  "user.read",
  "analytics.read",
  "branch.read",
  "customer.read",
];

router.use(authMiddleware);

registerOperationRoute(
  router,
  workbenchCoreOperations.overview.get,
  canAny(
    "inventory.read",
    "analytics.read",
    "pos.sale.create",
    "repair.read",
    "user.read",
    "branch.read",
    "customer.read",
  ),
  controller.getOverview,
);
registerOperationRoute(
  router,
  workbenchCoreOperations.branches.list,
  canAny(...commonPermissions),
  controller.listBranches,
);
registerOperationRoute(
  router,
  workbenchCoreOperations.notifications.list,
  canAny(...commonPermissions),
  controller.listNotifications,
);
registerOperationRoute(
  router,
  workbenchCoreOperations.notifications.markAllRead,
  canAny(...commonPermissions),
  controller.markAllNotificationsRead,
);
registerOperationRoute(
  router,
  workbenchCoreOperations.notifications.markRead,
  canAny(...commonPermissions),
  controller.markNotificationRead,
);

export default router;
