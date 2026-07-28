import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { getRoleName, getScope } from "@/modules/workbench/service/workbench-scope.service.js";
import { assertRole, toNumber } from "../workbench-service-helpers.js";

async function sendBranchReport(userId, payload = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.STORE_SUPERVISOR], "Only store supervisor can send branch reports");

  const branches = await repo.listBranchesByScope({ branchIds });
  const primaryBranch = branches[0];
  if (!primaryBranch) {
    throw { status: 400, message: "Supervisor is not assigned to any branch", code: "VALIDATION_ERROR" };
  }

  const [overview, posOrders, onlineOrders, faultyProducts, stocktakings] = await Promise.all([
    repo.getOverview({ branchIds }),
    repo.listPosOrders({ branchIds, status: undefined }),
    repo.listOnlineOrders({ branchIds, status: undefined }),
    repo.listFaultyProducts({ branchIds, status: undefined }),
    repo.listStocktakings({ branchIds, status: undefined }),
  ]);

  const statusCounts = onlineOrders.reduce((accumulator, item) => {
    const key = String(item.status || "UNKNOWN");
    accumulator[key] = (accumulator[key] || 0) + 1;
    return accumulator;
  }, {});

  const summary = {
    branchName: primaryBranch.name,
    posRevenue: toNumber(overview.posRevenue),
    onlineRevenue: toNumber(overview.onlineRevenue),
    posOrders: posOrders.length,
    onlineOrders: onlineOrders.length,
    faultyProducts: faultyProducts.length,
    pendingTransfers: overview.pendingTransfers || 0,
    stocktakingDrafts: overview.stocktakingDrafts || 0,
    submittedStocktakings: stocktakings.filter((item) => item.status === "SUBMITTED").length,
    orderStatusCounts: statusCounts,
  };

  const report = await repo.sendBranchReport({
    branchId: primaryBranch.id,
    actorId: userId,
    summary,
    note: payload.note,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "branch-report.send",
    description: `Sent branch report for ${primaryBranch.name}`,
    newValue: { branchId: primaryBranch.id, ...summary, note: payload.note || null },
  });

  return report;
}

async function getBodSummary(userId) {
  const { branchIds } = await getScope(userId);
  return repo.getBodSummary({ branchIds });
}

export {
  getBodSummary,
  sendBranchReport,
};
