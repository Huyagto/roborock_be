import express from "express";
import {
  authMiddleware,
  requirePermission,
  validate,
} from "@/middleware/index.js";
import * as controller from "@/modules/notifications/controller/notifications-storefront.controller.js";
import { notificationsStorefrontOperations } from "@/modules/notifications/contract/notifications-storefront.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();

registerOperationRoute(
  router,
  notificationsStorefrontOperations.list,
  authMiddleware,
  requirePermission("notification.read"),
  validate(notificationsStorefrontOperations.list.request.query, "query"),
  controller.listNotifications,
);
registerOperationRoute(
  router,
  notificationsStorefrontOperations.markAllRead,
  authMiddleware,
  requirePermission("notification.update"),
  controller.markAllNotificationsRead,
);
registerOperationRoute(
  router,
  notificationsStorefrontOperations.markRead,
  authMiddleware,
  requirePermission("notification.update"),
  controller.markNotificationRead,
);
registerOperationRoute(
  router,
  notificationsStorefrontOperations.update,
  authMiddleware,
  requirePermission("notification.update"),
  validate(notificationsStorefrontOperations.update.request.body),
  controller.updateNotificationStatus,
);

export default router;
