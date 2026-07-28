import * as service from "@/modules/notifications/service/notifications-storefront.service.js";
import success from "@/shared/responses/success.js";

async function listNotifications(req, res, next) {
  try {
    return success(
      res,
      200,
      "Notifications retrieved successfully",
      await service.listNotifications(req.user.id, req.query),
    );
  } catch (error) {
    return next(error);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    return success(
      res,
      200,
      "Notification marked as read",
      await service.markNotificationRead(req.user.id, req.params.id),
    );
  } catch (error) {
    return next(error);
  }
}

async function updateNotificationStatus(req, res, next) {
  try {
    return success(
      res,
      200,
      "Notification updated successfully",
      await service.updateNotificationStatus(
        req.user.id,
        req.params.id,
        req.validated.isRead,
      ),
    );
  } catch (error) {
    return next(error);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    return success(
      res,
      200,
      "Notifications marked as read",
      await service.markAllNotificationsRead(req.user.id),
    );
  } catch (error) {
    return next(error);
  }
}

export {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationStatus,
};
