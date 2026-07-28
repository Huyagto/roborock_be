import prisma from "@/config/prisma.js";

async function listNotifications(customerId, query = {}) {
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));
  const requestedRead = query.unreadOnly === "true" ? false : query.isRead === "true" ? true : query.isRead === "false" ? false : undefined;
  const where = {
    userId: Number(customerId),
    ...(typeof requestedRead === "boolean" ? { isRead: requestedRead } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
  };
  const [items, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      select: { id: true, title: true, message: true, entityType: true, entityId: true, actionUrl: true, metadata: true, isRead: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: Number(customerId), isRead: false } }),
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }, unreadCount };
}

async function markNotificationRead(customerId, id) {
  const notification = await prisma.notification.findFirst({
    where: {
      id: Number(id),
      userId: Number(customerId),
    },
    select: { id: true },
  });

  if (!notification) {
    throw {
      status: 404,
      code: "NOTIFICATION_NOT_FOUND",
      message: "Notification not found",
    };
  }

  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: true },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      entityType: true, entityId: true, actionUrl: true, metadata: true, createdAt: true,
    },
  });
}

async function updateNotificationStatus(customerId, id, isRead) {
  const notification = await prisma.notification.findFirst({ where: { id: Number(id), userId: Number(customerId) }, select: { id: true } });
  if (!notification) throw { status: 404, code: "NOTIFICATION_NOT_FOUND", message: "Notification not found" };
  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: Boolean(isRead) },
    select: { id: true, title: true, message: true, entityType: true, entityId: true, actionUrl: true, metadata: true, isRead: true, createdAt: true },
  });
}

async function markAllNotificationsRead(customerId) {
  const result = await prisma.notification.updateMany({ where: { userId: Number(customerId), isRead: false }, data: { isRead: true } });
  return { updatedCount: result.count };
}

export {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationStatus,
};

