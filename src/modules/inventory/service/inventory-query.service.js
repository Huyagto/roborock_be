import * as repo from "@/modules/inventory/repository/inventory.repository.js";
import { getScope } from "@/modules/inventory/service/inventory-scope.service.js";
import { toNumber } from "@/modules/inventory/domain/inventory.policy.js";

async function listInventory(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listInventory({
    branchIds,
    warehouseId: query.warehouseId,
    search: query.search,
  });
  return items.map((item) => ({
    ...item,
    product: {
      ...item.product,
      pricePos: toNumber(item.product.pricePos),
      priceOnline: toNumber(item.product.priceOnline),
    },
  }));
}

async function listInventoryHistory(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listInventoryTransactions({
    branchIds,
    warehouseId: query.warehouseId,
    search: query.search,
    type: query.type,
  });
}

async function listLowStockAlerts(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listLowStockAlerts({
    branchIds,
    warehouseId: query.warehouseId,
    threshold: query.threshold,
  });
}

export {
  listInventory,
  listInventoryHistory,
  listLowStockAlerts,
};
