import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";

export {
  buildProcurementSourcingSnapshot,
  listProcurementRequests,
} from "./procurement-query.repository.js";
export {
  createProcurementRequest,
  updateProcurementRequestStatus,
} from "./procurement-request.repository.js";
export {
  createProcurementInternalTransfer,
} from "./procurement-transfer.repository.js";
export {
  listProcurementApprovalHistory,
} from "./procurement-approval-history.repository.js";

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
    ...(userScope.branchStaffs || []).map(
      (item) => item.branchId,
    ),
    ...(userScope.managedBranches || []).map((item) => item.id),
  ]);
  return [...ids];
}

export { deriveBranchIds, findUserScope };
