import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { getScope } from "@/modules/workbench/service/workbench-scope.service.js";

async function listNotifications(userId, query = {}) {
  await getScope(userId);
  return repo.listNotifications({ userId, unreadOnly: query.unreadOnly === true || query.unreadOnly === "true", limit: query.limit });
}

async function markNotificationRead(userId, id) {
  await getScope(userId);
  const notification = await repo.markNotificationRead({ userId, id });
  if (!notification) throw { status: 404, message: "Notification not found", code: "RESOURCE_NOT_FOUND" };
  return notification;
}

async function markAllNotificationsRead(userId) {
  await getScope(userId);
  return repo.markAllNotificationsRead({ userId });
}

export { listNotifications, markAllNotificationsRead, markNotificationRead };
