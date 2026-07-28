import * as repository from "@/modules/notifications/repository/notifications-storefront.repository.js";

function notificationNotFoundError() {
  return {
    status: 404,
    code: "NOTIFICATION_NOT_FOUND",
    message: "Notification not found",
  };
}

function notificationReadFilter(query) {
  if (query.unreadOnly === "true") return false;
  if (query.isRead === "true") return true;
  if (query.isRead === "false") return false;
  return undefined;
}

async function listNotifications(customerId, query = {}) {
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));
  const requestedRead = notificationReadFilter(query);
  const where = {
    userId: Number(customerId),
    ...(typeof requestedRead === "boolean" ? { isRead: requestedRead } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
  };
  const [items, total, unreadCount] = await Promise.all([
    repository.findNotifications({
      where,
      skip: (page - 1) * limit,
      take: limit,
    }),
    repository.countNotifications(where),
    repository.countUnreadNotifications(customerId),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    unreadCount,
  };
}

async function requireOwnedNotification(customerId, notificationId) {
  const notification = await repository.findOwnedNotification(
    customerId,
    notificationId,
  );
  if (!notification) throw notificationNotFoundError();
  return notification;
}

async function markNotificationRead(customerId, notificationId) {
  const notification = await requireOwnedNotification(
    customerId,
    notificationId,
  );
  return repository.updateNotification(notification.id, { isRead: true });
}

async function updateNotificationStatus(customerId, notificationId, isRead) {
  const notification = await requireOwnedNotification(
    customerId,
    notificationId,
  );
  return repository.updateNotification(notification.id, {
    isRead: Boolean(isRead),
  });
}

async function markAllNotificationsRead(customerId) {
  const result = await repository.markAllNotificationsRead(customerId);
  return { updatedCount: result.count };
}

export {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationStatus,
};
