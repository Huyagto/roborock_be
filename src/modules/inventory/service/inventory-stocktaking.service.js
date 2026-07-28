import * as repo from "@/modules/inventory/repository/inventory.repository.js";
import { assertInventoryTransition } from "@/modules/inventory-workflows/domain/inventory-workflows.policy.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { getRoleName, getScope } from "@/modules/inventory/service/inventory-scope.service.js";
import { assertRole } from "@/modules/inventory/domain/inventory.policy.js";

async function listStocktakings(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listStocktakings({
    branchIds,
    status: query.status,
  });
}

async function createStocktaking(userId, payload) {
  const { branchIds } = await getScope(userId);
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  return repo.createStocktaking({
    warehouseId: payload.warehouseId,
    createdBy: userId,
    note: payload.note,
    items: payload.items,
  });
}

async function updateStocktakingStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const stocktakings = await repo.listStocktakings({ branchIds, status: undefined });
  const existed = stocktakings.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Stocktaking not found", code: "RESOURCE_NOT_FOUND" };
  assertInventoryTransition("stocktaking", existed.status, payload.status);

  if (["COUNTING", "SUBMITTED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only warehouse staff can count and submit stocktaking reports");
  } else if (["STORE_REVIEWING", "CONFIRMED", "RECOUNT_REQUIRED", "REJECTED", "POSTED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only supervisor or operations can review and post stocktaking");
  }

  const updated = await repo.updateStocktakingStatus(id, {
    status: payload.status,
    actorId: userId,
    note: payload.note,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "stocktaking.status.update",
    description: `Updated stocktaking #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return updated;
}

export {
  createStocktaking,
  listStocktakings,
  updateStocktakingStatus,
};
