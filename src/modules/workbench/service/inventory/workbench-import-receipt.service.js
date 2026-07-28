import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { getScope } from "@/modules/workbench/service/workbench-scope.service.js";
import { toNumber } from "../workbench-service-helpers.js";

function mapImportReceipt(item) {
  return {
    ...item,
    items: item.items.map((row) => ({
      ...row,
      importPrice: toNumber(row.importPrice),
    })),
  };
}

async function listImportReceipts(userId) {
  const { branchIds } = await getScope(userId);
  const [items, suppliers] = await Promise.all([
    repo.listImportReceipts({ branchIds }),
    repo.listSuppliers(),
  ]);

  return {
    items: items.map(mapImportReceipt),
    suppliers,
  };
}

export { listImportReceipts };
