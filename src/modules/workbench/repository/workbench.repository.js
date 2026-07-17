import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  ACTIVE_FAULTY_STATUSES,
  POS_REVENUE_STATUSES,
  WAREHOUSE_PROCESSING_ORDER_STATUSES,
} from "@/modules/workbench/repository/workbench.repository.constants.js";
import { decimalToNumber } from "@/modules/workbench/repository/workbench.repository.helpers.js";

import {
  getBodSummary,
  getBranchPerformanceReport,
  getFaultyProductAnalytics,
  getPosOrderInvoice,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listFaultyProductDecisionHistory,
  listLowStockAlerts,
  listProcurementApprovalHistory,
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
  sendBranchReport,
} from "@/modules/workbench/repository/workbench-report.repository.js";

import {
  actOnInventoryAllocation,
  buildProcurementSourcingSnapshot,
  createFaultyProduct,
  createProcurementRequest,
  createProcurementInternalTransfer,
  createStocktaking,
  createTransferRequest,
  assignTransferReceiver,
  escalateFaultyProductToBod,
  listFaultyProducts,
  listImportReceipts,
  listInventory,
  listInventoryAllocations,
  listInventoryTransactions,
  listProcurementRequests,
  listStocktakings,
  listSuppliers,
  listTransfers,
  listEligibleTransferReceivers,
  resolveTransferDiscrepancy,
  updateFaultyProductStatus,
  updateProcurementRequestStatus,
  updateStocktakingStatus,
  updateTransferRequestStatus,
} from "@/modules/workbench/repository/workbench-inventory.repository.js";
import {
  cancelPosOrder, completeOnlinePickRequest, completePosPickRequest, createPosSale, getPosOrder, listOnlineOrders,
  listPosOrders, listWarehousePickRequests, rejectWarehousePickRequest, updateOnlineOrderDetails, updateOnlineOrderStatus, updatePosOrderStatus,
} from "@/modules/workbench/repository/workbench-orders.repository.js";
import {
  createCustomer, createCustomerTicket, getCustomerById, getCustomerCareHistory, getPosOrderForCustomerTicket,
  listCustomers, listCustomerTickets, updateCustomer, updateCustomerTicketStatus,
} from "@/modules/workbench/repository/workbench-customer.repository.js";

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

async function listWarehousesByScope({ branchIds }) {
  const where = branchIds ? { branchId: { in: branchIds } } : {};

  return prisma.warehouse.findMany({
    where,
    select: {
      id: true,
      name: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
    },
    orderBy: [{ branchId: "asc" }, { name: "asc" }],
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
      where: { ...orderWhere, status: { not: "CANCELLED" } },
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

   if ([ROLES.POS_STAFF, ROLES.CUSTOMER_SERVICE_STAFF, ROLES.WAREHOUSE_STAFF, ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR].includes(userScope.role?.name)) {
    return userScope.branchStaffs?.[0]?.branchId ? [userScope.branchStaffs[0].branchId] : [];
  }

  const ids = new Set([
    ...(userScope.branchStaffs || []).map((item) => item.branchId),
    ...(userScope.managedBranches || []).map((item) => item.id),
  ]);

  return [...ids];
}

export {
  cancelPosOrder,
  createCustomer,
  createFaultyProduct,
  createPosSale,
  createCustomerTicket,
  createProcurementRequest,
  createProcurementInternalTransfer,
  createStocktaking,
  createTransferRequest,
  assignTransferReceiver,
  escalateFaultyProductToBod,
  deriveBranchIds,
  findUserScope,
  getBranchPerformanceReport,
  getBodSummary,
  getCustomerById,
  getCustomerCareHistory,
  getFaultyProductAnalytics,
  getPosOrderForCustomerTicket,
  getPosOrder,
  listFaultyProductDecisionHistory,
  getOverview,
  getPosOrderInvoice,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listCustomers,
  listCustomerTickets,
  listBranchesByScope,
  listFaultyProducts,
  listImportReceipts,
  listInventoryAllocations,
  listInventory,
  listLowStockAlerts,
  listInventoryTransactions,
  listNotifications,
  listOnlineOrders,
  listPosOrders,
  listProcurementApprovalHistory,
  listProcurementRequests,
  buildProcurementSourcingSnapshot,
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
  rejectWarehousePickRequest,
  resolveTransferDiscrepancy,
  actOnInventoryAllocation,
  listWarehousePickRequests,
  listSuppliers,
  listStocktakings,
  listTransfers,
  listEligibleTransferReceivers,
  listWarehousesByScope,
  markNotificationRead,
  markAllNotificationsRead,
  sendBranchReport,
  updateOnlineOrderDetails,
  updateOnlineOrderStatus,
  updatePosOrderStatus,
  updateCustomer,
  completeOnlinePickRequest,
  completePosPickRequest,
  updateCustomerTicketStatus,
  updateFaultyProductStatus,
  updateStocktakingStatus,
  updateProcurementRequestStatus,
  updateTransferRequestStatus,
};
