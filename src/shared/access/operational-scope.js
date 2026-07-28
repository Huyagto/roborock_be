import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";

const GLOBAL_OPERATIONAL_ROLES = new Set([
  ROLES.SYSTEM_ADMIN,
  ROLES.OPERATIONS_MANAGER,
  ROLES.BOD,
  ROLES.PRODUCT_MANAGER,
]);

const SINGLE_BRANCH_OPERATIONAL_ROLES = new Set([
  ROLES.POS_STAFF,
  ROLES.CUSTOMER_SERVICE_STAFF,
  ROLES.WAREHOUSE_STAFF,
  ROLES.TECHNICAL_STAFF,
  ROLES.STORE_SUPERVISOR,
]);

function findOperationalUserScope(userId) {
  return prisma.user.findUnique({
    where: { id: Number(userId) },
    select: {
      id: true,
      role: { select: { name: true } },
      branchStaffs: {
        select: {
          branchId: true,
          assignedAt: true,
        },
        orderBy: { assignedAt: "desc" },
      },
      managedBranches: {
        select: { id: true },
      },
    },
  });
}

function deriveOperationalBranchIds(userScope) {
  if (!userScope) return [];
  if (
    GLOBAL_OPERATIONAL_ROLES.has(userScope.role?.name)
  ) {
    return null;
  }
  if (
    SINGLE_BRANCH_OPERATIONAL_ROLES.has(
      userScope.role?.name,
    )
  ) {
    return userScope.branchStaffs?.[0]?.branchId
      ? [userScope.branchStaffs[0].branchId]
      : [];
  }

  return [
    ...new Set([
      ...(userScope.branchStaffs || []).map(
        (item) => item.branchId,
      ),
      ...(userScope.managedBranches || []).map(
        (item) => item.id,
      ),
    ]),
  ];
}

async function getOperationalScope(userId) {
  const user = await findOperationalUserScope(userId);
  if (!user) {
    throw {
      status: 404,
      message: "User not found",
      code: "RESOURCE_NOT_FOUND",
    };
  }

  return {
    user,
    branchIds: deriveOperationalBranchIds(user),
  };
}

function operationalBranchScopePayload(branchIds) {
  return branchIds === null
    ? { scope: "global", branchIds: [] }
    : { scope: "branch", branchIds };
}

export {
  deriveOperationalBranchIds,
  findOperationalUserScope,
  getOperationalScope,
  operationalBranchScopePayload,
};
