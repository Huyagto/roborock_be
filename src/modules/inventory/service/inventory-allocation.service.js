import * as repo from "@/modules/inventory/repository/inventory.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { getRoleName, getScope } from "@/modules/inventory/service/inventory-scope.service.js";
import { assertRole } from "@/modules/inventory/domain/inventory.policy.js";

async function listInventoryAllocations(userId, query = {}) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF, ROLES.OPERATIONS_MANAGER], "Only warehouse or operations can view allocations");
  return repo.listInventoryAllocations({ branchIds: scope.branchIds, status: query.status || "PROPOSED" });
}

async function actOnInventoryAllocation(userId, id, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF], "Only warehouse can confirm or cancel allocations");
  const result = await repo.actOnInventoryAllocation({ id, actorId: userId, branchIds: scope.branchIds, ...payload });
  await recordAudit({ userId, module: "workbench", action: `allocation.${payload.action.toLowerCase()}`, description: `${payload.action} allocation #${id}`, newValue: payload });
  return result;
}

export {
  actOnInventoryAllocation,
  listInventoryAllocations,
};
