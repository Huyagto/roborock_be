import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { getScope } from "@/modules/workbench/service/workbench-scope.service.js";
import { branchScopePayload } from "./workbench-service-helpers.js";

async function getOverview(userId) {
  const { branchIds } = await getScope(userId);
  const summary = await repo.getOverview({ branchIds });

  return {
    ...summary,
    ...branchScopePayload(branchIds),
  };
}

async function listBranches(userId) {
  const { branchIds } = await getScope(userId);
  return repo.listBranchesByScope({ branchIds });
}

async function listWarehouses(userId) {
  const { branchIds } = await getScope(userId);
  return repo.listWarehousesByScope({ branchIds });
}

export { getOverview, listBranches, listWarehouses };

