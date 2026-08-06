import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  ACTIVE_FAULTY_STATUSES,
  POS_REVENUE_STATUSES,
  WAREHOUSE_PROCESSING_ORDER_STATUSES,
} from "@/modules/reporting/domain/reporting.constants.js";
import {
  decimalToNumber,
} from "@/modules/reporting/domain/reporting.normalizers.js";
import {
  getBranchPerformanceReport,
  getFaultyProductAnalytics,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
} from "@/modules/reporting/repository/reporting-analytics.repository.js";
import {
  getBodSummary,
  listFaultyProductDecisionHistory,
} from "@/modules/reporting/repository/reporting-history.repository.js";
import {
  sendBranchReport,
} from "@/modules/reporting/repository/reporting-notification.repository.js";
import {
  listPosOrders,
} from "@/modules/pos/repository/pos-order.repository.js";
import {
  listOnlineOrders,
} from "@/modules/customer-care/repository/online-order.repository.js";
import {
  listFaultyProducts,
} from "@/modules/inventory/repository/inventory-faulty.repository.js";
import {
  listStocktakings,
} from "@/modules/inventory/repository/inventory-stocktaking.repository.js";

async function findUserScope(userId) {
  return prisma.user.findUnique({
    where: { id: Number(userId) },
    select: {
      id: true,
      role: { select: { name: true } },
      branchStaffs: {
        select: { branchId: true, assignedAt: true },
        orderBy: { assignedAt: "desc" },
      },
      managedBranches: { select: { id: true } },
    },
  });
}

function roleHasGlobalScope(roleName) {
  return [
    ROLES.SYSTEM_ADMIN,
    ROLES.OPERATIONS_MANAGER,
    ROLES.BOD,
    ROLES.PRODUCT_MANAGER,
  ].includes(roleName);
}

function deriveBranchIds(userScope) {
  if (!userScope) return [];
  if (roleHasGlobalScope(userScope.role?.name)) return null;

  if (
    [
      ROLES.POS_STAFF,
      ROLES.CUSTOMER_SERVICE_STAFF,
      ROLES.WAREHOUSE_STAFF,
      ROLES.TECHNICAL_STAFF,
      ROLES.STORE_SUPERVISOR,
    ].includes(userScope.role?.name)
  ) {
    return userScope.branchStaffs?.[0]?.branchId
      ? [userScope.branchStaffs[0].branchId]
      : [];
  }

  const ids = new Set([
    ...(userScope.branchStaffs || []).map((item) => item.branchId),
    ...(userScope.managedBranches || []).map((item) => item.id),
  ]);
  return [...ids];
}

async function listBranchesByScope({ branchIds }) {
  return prisma.branch.findMany({
    where: branchIds ? { id: { in: branchIds } } : {},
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
  const inventoryWhere = branchIds
    ? { warehouse: { branchId: { in: branchIds } } }
    : {};
  const transferWhere = branchIds
    ? {
        OR: [
          { fromWarehouse: { branchId: { in: branchIds } } },
          { toWarehouse: { branchId: { in: branchIds } } },
        ],
      }
    : {};
  const branchWhere = branchIds ? { branchId: { in: branchIds } } : {};

  const [
    branchCount,
    inventoryAggregate,
    pendingTransfers,
    stocktakingDrafts,
    posRevenue,
    onlineRevenue,
    pendingFaulty,
    pendingOrders,
  ] = await Promise.all([
    prisma.branch.count({
      where: branchIds ? { id: { in: branchIds } } : {},
    }),
    prisma.inventory.aggregate({
      where: inventoryWhere,
      _sum: { availableQuantity: true, faultyQuantity: true },
      _count: { _all: true },
    }),
    prisma.transferRequest.count({
      where: { ...transferWhere, status: "PENDING" },
    }),
    prisma.stocktaking.count({
      where: {
        ...(branchIds
          ? { warehouse: { branchId: { in: branchIds } } }
          : {}),
        status: "DRAFT",
      },
    }),
    prisma.posOrder.aggregate({
      where: { ...branchWhere, status: { in: POS_REVENUE_STATUSES } },
      _sum: { totalAmount: true },
    }),
    prisma.order.aggregate({
      where: {
        ...branchWhere,
        status: { not: "CANCELLED" },
        payments: { some: { status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } } },
      },
      _sum: { totalAmount: true },
    }),
    prisma.faultyProduct.count({
      where: {
        ...(branchIds
          ? { warehouse: { branchId: { in: branchIds } } }
          : {}),
        status: { in: ACTIVE_FAULTY_STATUSES },
      },
    }),
    prisma.order.count({
      where: {
        ...branchWhere,
        status: { in: WAREHOUSE_PROCESSING_ORDER_STATUSES },
      },
    }),
  ]);

  return {
    branchCount,
    inventorySkuCount: inventoryAggregate._count._all,
    availableUnits: inventoryAggregate._sum.availableQuantity || 0,
    faultyUnits: inventoryAggregate._sum.faultyQuantity || 0,
    pendingTransfers,
    stocktakingDrafts,
    posRevenue: decimalToNumber(posRevenue._sum.totalAmount),
    onlineRevenue: decimalToNumber(onlineRevenue._sum.totalAmount),
    pendingFaulty,
    pendingOrders,
  };
}

export {
  deriveBranchIds,
  findUserScope,
  getBodSummary,
  getBranchPerformanceReport,
  getFaultyProductAnalytics,
  getOverview,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listBranchesByScope,
  listFaultyProductDecisionHistory,
  listFaultyProducts,
  listOnlineOrders,
  listPosOrders,
  listStocktakings,
  sendBranchReport,
};
