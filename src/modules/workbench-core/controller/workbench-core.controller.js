import * as service from "@/modules/workbench-core/service/workbench-core.service.js";
import {
  normalizeWorkbenchResponseData,
} from "@/shared/responses/normalize-operational-response.js";
import success from "@/shared/responses/success.js";

async function send(res, next, message, operation) {
  try {
    return success(
      res,
      200,
      message,
      normalizeWorkbenchResponseData(await operation()),
    );
  } catch (error) {
    next(error);
  }
}

function getOverview(req, res, next) {
  return send(
    res,
    next,
    "Workbench overview retrieved successfully",
    () => service.getOverview(req.user.id),
  );
}

function listBranches(req, res, next) {
  return send(
    res,
    next,
    "Branches retrieved successfully",
    () => service.listBranches(req.user.id),
  );
}

function listNotifications(req, res, next) {
  return send(
    res,
    next,
    "Notifications retrieved successfully",
    () => service.listNotifications(req.user.id, req.query),
  );
}

function markNotificationRead(req, res, next) {
  return send(
    res,
    next,
    "Notification marked as read",
    () =>
      service.markNotificationRead(
        req.user.id,
        req.params.id,
      ),
  );
}

function markAllNotificationsRead(req, res, next) {
  return send(
    res,
    next,
    "All notifications marked as read",
    () => service.markAllNotificationsRead(req.user.id),
  );
}

export {
  getOverview,
  listBranches,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
};
