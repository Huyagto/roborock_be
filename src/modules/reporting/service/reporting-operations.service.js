import * as repository from "@/modules/reporting/repository/reporting-operations.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

function getRoleName(scope) {
  return scope.user?.role?.name;
}

function assertRole(
  roleName,
  allowedRoles,
  message = "Role is not allowed for this workflow step",
) {
  if (!allowedRoles.includes(roleName)) {
    throw { status: 403, message, code: "PERMISSION_DENIED" };
  }
}

async function getScope(userId) {
  const user = await repository.findUserScope(userId);
  if (!user) {
    throw {
      status: 404,
      message: "User not found",
      code: "RESOURCE_NOT_FOUND",
    };
  }
  return {
    user,
    branchIds: repository.deriveBranchIds(user),
  };
}

async function withBranchScope(userId, handler) {
  const { branchIds } = await getScope(userId);
  return handler(branchIds);
}

function getStaffSalesReport(userId, query = {}) {
  return withBranchScope(userId, (branchIds) =>
    repository.getStaffSalesReport({
      branchIds,
      branchId: query.branchId,
      limit: query.limit,
    }));
}

function getBranchPerformanceReport(userId, query = {}) {
  return withBranchScope(userId, (branchIds) =>
    repository.getBranchPerformanceReport({
      branchIds,
      limit: query.limit,
    }));
}

function getSlowMovingInventoryReport(userId, query = {}) {
  return withBranchScope(userId, (branchIds) =>
    repository.getSlowMovingInventoryReport({
      branchIds,
      daysWithoutMovement: query.daysWithoutMovement,
      limit: query.limit,
    }));
}

function getFaultyProductAnalytics(userId) {
  return withBranchScope(userId, (branchIds) =>
    repository.getFaultyProductAnalytics({ branchIds }));
}

function listFaultyProductDecisionHistory(userId, query = {}) {
  return withBranchScope(userId, (branchIds) =>
    repository.listFaultyProductDecisionHistory({
      branchIds,
      limit: query.limit,
    }));
}

async function getBodSummary(userId) {
  const { branchIds } = await getScope(userId);
  return repository.getBodSummary({ branchIds });
}

async function sendBranchReport(userId, payload = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(
    getRoleName(scope),
    [ROLES.STORE_SUPERVISOR],
    "Only store supervisor can send branch reports",
  );

  const branches = await repository.listBranchesByScope({ branchIds });
  const primaryBranch = branches[0];
  if (!primaryBranch) {
    throw {
      status: 400,
      message: "Supervisor is not assigned to any branch",
      code: "VALIDATION_ERROR",
    };
  }

  const [
    overview,
    posOrders,
    onlineOrders,
    faultyProducts,
    stocktakings,
  ] = await Promise.all([
    repository.getOverview({ branchIds }),
    repository.listPosOrders({ branchIds, status: undefined }),
    repository.listOnlineOrders({ branchIds, status: undefined }),
    repository.listFaultyProducts({ branchIds, status: undefined }),
    repository.listStocktakings({ branchIds, status: undefined }),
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
    submittedStocktakings: stocktakings.filter(
      (item) => item.status === "SUBMITTED",
    ).length,
    orderStatusCounts: statusCounts,
  };

  const report = await repository.sendBranchReport({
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
    newValue: {
      branchId: primaryBranch.id,
      ...summary,
      note: payload.note || null,
    },
  });

  return report;
}

export {
  getBodSummary,
  getBranchPerformanceReport,
  getFaultyProductAnalytics,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listFaultyProductDecisionHistory,
  sendBranchReport,
};
