import * as repo from "@/modules/access-management/repository/access-management.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { invalidatePrefix, remember } from "@/shared/cache/memory-cache.js";

import {
  branchDto,
  branchPayloadDto,
} from "./access-management.helpers.js";

async function listBranches() {
  const branches = await remember("access:branches", () => repo.listBranchesDetailed(), 30_000, 60_000);
  return branches.map(branchDto);
}

async function getBranch(id) {
  const branch = await repo.getBranch(id);
  if (!branch) throw { status: 404, message: "Branch not found", code: "RESOURCE_NOT_FOUND" };
  return branchDto(branch);
}

async function validateBranchManager(managerId, excludeBranchId) {
  if (!managerId) return;
  const [manager, managedBranch] = await Promise.all([
    repo.getUserWithRole(managerId),
    repo.findBranchByManagerId(managerId, excludeBranchId),
  ]);
  if (!manager || manager.role?.name !== ROLES.STORE_SUPERVISOR) {
    throw {
      status: 400,
      code: "INVALID_BRANCH_MANAGER",
      message: "Quản lý chi nhánh phải có vai trò Supervisor.",
    };
  }
  if (managedBranch) {
    throw {
      status: 409,
      code: "BRANCH_MANAGER_ALREADY_ASSIGNED",
      message: `Supervisor này đang quản lý chi nhánh ${managedBranch.name}.`,
      details: { branchId: managedBranch.id, branchName: managedBranch.name },
    };
  }
}

async function createBranch(payload, actor) {
  const branchData = branchPayloadDto(payload);
  await validateBranchManager(branchData.managerId);

  const createdBranch = await repo.createBranch(branchData);
  invalidatePrefix("access:branches");
  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "branch.create",
    description: `Created branch ${createdBranch.name}`,
    newValue: branchDto(createdBranch),
    ipAddress: actor?.ipAddress,
  });

  return branchDto(createdBranch);
}

async function updateBranch(id, payload, actor) {
  const currentBranch = await repo.listBranchesDetailed().then((items) => items.find((item) => Number(item.id) === Number(id)));
  if (!currentBranch) throw { status: 404, message: "Branch not found", code: "RESOURCE_NOT_FOUND" };

  const branchData = branchPayloadDto(payload);
  await validateBranchManager(branchData.managerId, id);
  const updatedBranch = await repo.updateBranch(id, branchData);
  invalidatePrefix("access:branches");
  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "branch.update",
    description: `Updated branch ${updatedBranch.name}`,
    oldValue: branchDto(currentBranch),
    newValue: branchDto(updatedBranch),
    ipAddress: actor?.ipAddress,
  });

  return branchDto(updatedBranch);
}

export {
  createBranch,
  getBranch,
  listBranches,
  updateBranch,
};

