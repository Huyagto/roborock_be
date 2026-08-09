import * as repository from "@/modules/inventory/repository/inventory.repository.js";
import { getScope } from "@/modules/inventory/service/inventory-scope.service.js";

export {
  listInventory,
  listInventoryHistory,
  listLowStockAlerts,
} from "./inventory-query.service.js";
export {
  actOnInventoryAllocation,
  listInventoryAllocations,
} from "./inventory-allocation.service.js";
export {
  listImportReceipts,
} from "./inventory-import-receipt.service.js";
export {
  createStocktaking,
  getStocktaking,
  listStocktakingItems,
  listStocktakings,
  reviewStocktakingItem,
  saveStocktakingItems,
  updateStocktakingStatus,
} from "./inventory-stocktaking.service.js";
export {
  createFaultyProduct,
  listFaultyProducts,
  updateFaultyProductStatus,
} from "./inventory-faulty-product.service.js";
export {
  escalateFaultyProductToBod,
} from "./inventory-faulty-escalation.service.js";
export {
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
} from "./inventory-stocktaking-discrepancy.service.js";
export {
  completeWarehousePickRequest,
  listWarehousePickRequests,
  rejectWarehousePickRequest,
} from "./inventory-warehouse-pick.service.js";
export { uploadInventoryEvidenceImage } from "./inventory-evidence.service.js";

async function listWarehouses(userId) {
  const { branchIds } = await getScope(userId);
  return repository.listWarehousesByScope({ branchIds });
}

export { listWarehouses };
