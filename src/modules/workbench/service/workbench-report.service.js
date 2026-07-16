import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { getScope } from "@/modules/workbench/service/workbench-scope.service.js";

async function withBranchScope(userId, handler) {
  const { branchIds } = await getScope(userId);
  return handler(branchIds);
}

const getStaffSalesReport = (userId, query = {}) => withBranchScope(userId, (branchIds) => repo.getStaffSalesReport({ branchIds, branchId: query.branchId, limit: query.limit }));
const getBranchPerformanceReport = (userId, query = {}) => withBranchScope(userId, (branchIds) => repo.getBranchPerformanceReport({ branchIds, limit: query.limit }));
const getSlowMovingInventoryReport = (userId, query = {}) => withBranchScope(userId, (branchIds) => repo.getSlowMovingInventoryReport({ branchIds, daysWithoutMovement: query.daysWithoutMovement, limit: query.limit }));
const getFaultyProductAnalytics = (userId) => withBranchScope(userId, (branchIds) => repo.getFaultyProductAnalytics({ branchIds }));
const listProcurementApprovalHistory = (userId, query = {}) => withBranchScope(userId, (branchIds) => repo.listProcurementApprovalHistory({ branchIds, limit: query.limit }));
const listFaultyProductDecisionHistory = (userId, query = {}) => withBranchScope(userId, (branchIds) => repo.listFaultyProductDecisionHistory({ branchIds, limit: query.limit }));

export { getBranchPerformanceReport, getFaultyProductAnalytics, getSlowMovingInventoryReport, getStaffSalesReport, listFaultyProductDecisionHistory, listProcurementApprovalHistory };
