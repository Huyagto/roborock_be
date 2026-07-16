import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";

const DEFAULT_GLOBAL_ROLES = new Set([ROLES.SYSTEM_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.BOD]);

async function getBranchActorScope(userId, globalRoles = DEFAULT_GLOBAL_ROLES) {
  const user = await prisma.user.findUnique({
    where: { id: Number(userId) },
    select: {
      role: { select: { name: true } },
      branchStaffs: { select: { branchId: true } },
      managedBranches: { select: { id: true } },
    },
  });
  if (!user) throw { status: 401, message: "Unauthorized" };

  const role = user.role.name;
  const branchIds = globalRoles.has(role)
    ? null
    : [...new Set([
        ...user.branchStaffs.map((row) => row.branchId),
        ...user.managedBranches.map((row) => row.id),
      ])];
  return { role, branchIds };
}

export { getBranchActorScope };
