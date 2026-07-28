import * as service from "@/modules/workbench/service/workbench.service.js";
import { created, ok } from "./workbench.controller.helpers.js";

async function listNotifications(req, res, next) {
  try {
    return ok(res, "Notifications retrieved successfully", await service.listNotifications(req.user.id, req.query));
  } catch (error) {
    next(error);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    return ok(res, "Notification marked as read", await service.markNotificationRead(req.user.id, req.params.id));
  } catch (error) {
    next(error);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    return ok(res, "All notifications marked as read", await service.markAllNotificationsRead(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function sendBranchReport(req, res, next) {
  try {
    return ok(res, "Branch report sent successfully", await service.sendBranchReport(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function getBodSummary(req, res, next) {
  try {
    return ok(res, "BOD summary retrieved successfully", await service.getBodSummary(req.user.id));
  } catch (error) {
    next(error);
  }
}

export {
  getBodSummary,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sendBranchReport,
};
