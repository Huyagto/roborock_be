import prisma from "@/config/prisma.js";

const notificationSelect = Object.freeze({
  id: true,
  title: true,
  message: true,
  entityType: true,
  entityId: true,
  actionUrl: true,
  metadata: true,
  isRead: true,
  createdAt: true,
});

function findNotifications({ where, skip, take }) {
  return prisma.notification.findMany({
    where,
    select: notificationSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });
}

function countNotifications(where) {
  return prisma.notification.count({ where });
}

function countUnreadNotifications(customerId) {
  return prisma.notification.count({
    where: {
      userId: Number(customerId),
      isRead: false,
    },
  });
}

function findOwnedNotification(customerId, notificationId) {
  return prisma.notification.findFirst({
    where: {
      id: Number(notificationId),
      userId: Number(customerId),
    },
    select: { id: true },
  });
}

function updateNotification(notificationId, data) {
  return prisma.notification.update({
    where: { id: Number(notificationId) },
    data,
    select: notificationSelect,
  });
}

function markAllNotificationsRead(customerId) {
  return prisma.notification.updateMany({
    where: {
      userId: Number(customerId),
      isRead: false,
    },
    data: { isRead: true },
  });
}

export {
  countNotifications,
  countUnreadNotifications,
  findNotifications,
  findOwnedNotification,
  markAllNotificationsRead,
  updateNotification,
};
