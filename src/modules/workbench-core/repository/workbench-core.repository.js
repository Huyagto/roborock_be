import prisma from "@/config/prisma.js";
import {
  ACTIVE_FAULTY_STATUSES,
  POS_REVENUE_STATUSES,
  WAREHOUSE_PROCESSING_ORDER_STATUSES,
} from "@/modules/workbench-core/domain/workbench-core.constants.js";

const decimalToNumber = (value) =>
  value == null ? 0 : Number(value);

async function listBranchesByScope({ branchIds }) {
  const where = branchIds ? { id: { in: branchIds } } : {};

  return prisma.branch.findMany({
    where,
    select: {
      id: true,
      name: true,
      city: true,
      district: true,
      status: true,
      manager: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
      warehouses: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });
}

async function getOverview({ branchIds }) {
  const inventoryWhere = branchIds ? { warehouse: { branchId: { in: branchIds } } } : {};
  const transferWhere = branchIds
    ? {
        OR: [
          { fromWarehouse: { branchId: { in: branchIds } } },
          { toWarehouse: { branchId: { in: branchIds } } },
        ],
      }
    : {};
  const posOrderWhere = branchIds ? { branchId: { in: branchIds } } : {};
  const faultyWhere = branchIds ? { warehouse: { branchId: { in: branchIds } } } : {};
  const orderWhere = branchIds ? { branchId: { in: branchIds } } : {};

  const [
    branchCount,
    inventoryAgg,
    pendingTransfers,
    stocktakingDrafts,
    posRevenue,
    onlineRevenue,
    pendingFaulty,
    pendingOrders,
  ] = await Promise.all([
    prisma.branch.count({ where: branchIds ? { id: { in: branchIds } } : {} }),
    prisma.inventory.aggregate({
      where: inventoryWhere,
      _sum: { availableQuantity: true, faultyQuantity: true },
      _count: { _all: true },
    }),
    prisma.transferRequest.count({ where: { ...transferWhere, status: "PENDING" } }),
    prisma.stocktaking.count({ where: { ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}), status: "DRAFT" } }),
    prisma.posOrder.aggregate({
      where: { ...posOrderWhere, status: { in: POS_REVENUE_STATUSES } },
      _sum: { totalAmount: true },
    }),
    prisma.order.aggregate({
      where: {
        ...orderWhere,
        status: { not: "CANCELLED" },
        payments: { some: { status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } } },
      },
      _sum: { totalAmount: true },
    }),
    prisma.faultyProduct.count({ where: { ...faultyWhere, status: { in: ACTIVE_FAULTY_STATUSES } } }),
    prisma.order.count({ where: { ...orderWhere, status: { in: WAREHOUSE_PROCESSING_ORDER_STATUSES } } }),
  ]);

  return {
    branchCount,
    inventorySkuCount: inventoryAgg._count._all,
    availableUnits: inventoryAgg._sum.availableQuantity || 0,
    faultyUnits: inventoryAgg._sum.faultyQuantity || 0,
    pendingTransfers,
    stocktakingDrafts,
    posRevenue: decimalToNumber(posRevenue._sum.totalAmount),
    onlineRevenue: decimalToNumber(onlineRevenue._sum.totalAmount),
    pendingFaulty,
    pendingOrders,
  };
}

async function listNotifications({ userId, unreadOnly = false, limit = 20 }) {
  return prisma.notification.findMany({
    where: {
      userId: Number(userId),
      ...(unreadOnly ? { isRead: false } : {}),
    },
    select: {
      id: true,
      title: true,
      message: true,
      entityType: true,
      entityId: true,
      actionUrl: true,
      metadata: true,
      isRead: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit) || 20,
  });
}

async function markNotificationRead({ userId, id }) {
  const notification = await prisma.notification.findFirst({
    where: {
      id: Number(id),
      userId: Number(userId),
    },
    select: { id: true },
  });

  if (!notification) return null;

  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: true },
    select: {
      id: true,
      title: true,
      message: true,
      entityType: true,
      entityId: true,
      actionUrl: true,
      metadata: true,
      isRead: true,
      createdAt: true,
    },
  });
}

async function markAllNotificationsRead({ userId }) {
  return prisma.notification.updateMany({
    where: { userId: Number(userId), isRead: false },
    data: { isRead: true },
  });
}

export {
  getOverview,
  listBranchesByScope,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
