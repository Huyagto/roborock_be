import * as repo from "@/modules/inventory/repository/inventory.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { assertFaultyProductTransition } from "@/modules/tech/domain/tech-workflow.policy.js";
import { getRoleName, getScope } from "@/modules/inventory/service/inventory-scope.service.js";
import { assertRole } from "@/modules/inventory/domain/inventory.policy.js";

async function listFaultyProducts(userId, query = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  return repo.listFaultyProducts({
    branchIds,
    status: query.status,
    warehouseReplacementOnly: getRoleName(scope) === ROLES.WAREHOUSE_STAFF,
  });
}

async function updateFaultyProductStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const items = await repo.listFaultyProducts({ branchIds, status: undefined });
  const existed = items.find((item) => Number(item.id) === Number(id));

  if (!existed) {
    throw { status: 404, message: "Faulty product not found", code: "RESOURCE_NOT_FOUND" };
  }

  const isWarehouseReceipt = roleName === ROLES.WAREHOUSE_STAFF && existed.status === "PENDING" && payload.status === "WARRANTY";
  if (isWarehouseReceipt && existed.afterSalesCaseId) {
    throw { status: 409, code: "USE_WARRANTY_REPLACEMENT_ENDPOINT", message: "Complete an approved warranty replacement with its replacement serial instead of updating the faulty-product status" };
  }
  if (["REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"].includes(payload.status) && !isWarehouseReceipt) {
    assertRole(roleName, [ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR, ROLES.BOD], "Only tech, supervisor or BOD can update faulty product workflow");
  }

  if (payload.status === "WARRANTY" && !isWarehouseReceipt) {
    assertRole(roleName, [ROLES.TECHNICAL_STAFF, ROLES.BOD], "Only technical staff or BOD can classify supplier warranty fault");
  }

  assertFaultyProductTransition({
    roleName,
    fromStatus: existed.status,
    toStatus: payload.status,
  });

  const updated = await repo.updateFaultyProductStatus(id, {
    status: payload.status,
    resolvedBy: userId,
    receivedByWarehouse: isWarehouseReceipt,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "faulty-product.status.update",
    description: `Updated faulty product #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return updated;
}

async function createFaultyProduct(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.POS_STAFF, ROLES.WAREHOUSE_STAFF, ROLES.TECHNICAL_STAFF], "Only service, POS, warehouse or tech can report faulty products");
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  const created = await repo.createFaultyProduct({
    warehouseId: payload.warehouseId,
    productId: payload.productId,
    reportedBy: userId,
    quantity: payload.quantity,
    reason: payload.reason,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "faulty-product.create",
    description: `Reported faulty product #${created.id}`,
    newValue: { id: created.id, status: created.status, productId: payload.productId },
  });

  return created;
}

export {
  createFaultyProduct,
  listFaultyProducts,
  updateFaultyProductStatus,
};
