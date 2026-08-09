import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";

export {
  listInventory,
  listInventoryTransactions,
} from "./inventory-read.repository.js";
export {
  actOnInventoryAllocation,
  listInventoryAllocations,
} from "./inventory-allocation.repository.js";
export {
  listImportReceipts,
  listSuppliers,
} from "./inventory-procurement-support.repository.js";
export {
  cancelStocktaking,
  createStocktaking,
  getStocktakingById,
  listStocktakingItems,
  listStocktakings,
  reviewStocktakingItem,
  saveStocktakingItems,
  startLegacyStocktaking,
  submitStocktaking,
} from "./inventory-stocktaking.repository.js";
export {
  createFaultyProduct,
  listFaultyProducts,
  updateFaultyProductStatus,
} from "./inventory-faulty.repository.js";
export {
  listLowStockAlerts,
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
} from "./inventory-stock-report.repository.js";
export {
  escalateFaultyProductToBod,
} from "./inventory-faulty-escalation.repository.js";
export {
  completeOnlinePickRequest,
  completePosPickRequest,
  listWarehousePickRequests,
  rejectWarehousePickRequest,
} from "./inventory-order-pick.repository.js";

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

async function listWarehousesByScope({ branchIds }) {
  return prisma.warehouse.findMany({
    where: branchIds ? { branchId: { in: branchIds } } : {},
    select: {
      id: true,
      name: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
    },
    orderBy: [{ branchId: "asc" }, { name: "asc" }],
  });
}

export {
  deriveBranchIds,
  findUserScope,
  listWarehousesByScope,
};
