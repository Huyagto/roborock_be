import { defineOperation } from "@/shared/contracts/operation.js";
import {
  reportingApprovalHistoryQuerySchema,
  reportingBodSummaryDataSchema,
  reportingBranchPerformanceDataSchema,
  reportingBranchPerformanceQuerySchema,
  reportingBranchReportDataSchema,
  reportingBranchReportSendBodySchema,
  reportingFaultyDecisionHistoryDataSchema,
  reportingFaultyProductAnalyticsDataSchema,
  reportingSlowMovingInventoryDataSchema,
  reportingSlowMovingInventoryQuerySchema,
  reportingStaffSalesDataSchema,
  reportingStaffSalesQuerySchema,
} from "@/modules/reporting/validation/reporting-operations.validation.js";

const commonMetadata = Object.freeze({
  owner: "reporting",
  audience: "operations",
  source: "src/modules/reporting/contract/reporting-operations.contract.js",
});

function successResponse(data) {
  return {
    status: 200,
    envelope: "success",
    data,
  };
}

const reportingOperations = Object.freeze({
  staffSales: defineOperation({
    ...commonMetadata,
    auth: "permissions:analytics.read|user.read|workflow.approve",
    operationId: "reporting.operations.staffSales.get",
    method: "get",
    path: "/workbench/reports/staff-sales",
    request: { query: reportingStaffSalesQuerySchema },
    response: successResponse(reportingStaffSalesDataSchema),
  }),
  branchPerformance: defineOperation({
    ...commonMetadata,
    auth: "permissions:analytics.read|workflow.approve",
    operationId: "reporting.operations.branchPerformance.get",
    method: "get",
    path: "/workbench/reports/branch-performance",
    request: { query: reportingBranchPerformanceQuerySchema },
    response: successResponse(reportingBranchPerformanceDataSchema),
  }),
  slowMovingInventory: defineOperation({
    ...commonMetadata,
    auth: "permissions:inventory.read|analytics.read|workflow.approve",
    operationId: "reporting.operations.slowMovingInventory.get",
    method: "get",
    path: "/workbench/reports/slow-moving-inventory",
    request: { query: reportingSlowMovingInventoryQuerySchema },
    response: successResponse(reportingSlowMovingInventoryDataSchema),
  }),
  faultyProducts: defineOperation({
    ...commonMetadata,
    auth: "permissions:repair.read|analytics.read|workflow.approve",
    operationId: "reporting.operations.faultyProducts.get",
    method: "get",
    path: "/workbench/reports/faulty-products",
    response: successResponse(reportingFaultyProductAnalyticsDataSchema),
  }),
  faultyProductDecisionHistory: defineOperation({
    ...commonMetadata,
    auth: "permissions:repair.read|workflow.approve|analytics.read",
    operationId: "reporting.operations.faultyProductDecisionHistory.list",
    method: "get",
    path: "/workbench/approval-history/faulty-products",
    request: { query: reportingApprovalHistoryQuerySchema },
    response: successResponse(reportingFaultyDecisionHistoryDataSchema),
  }),
  bodSummary: defineOperation({
    ...commonMetadata,
    auth: "permissions:partner.read|marketing.campaign.read|marketing.lead.read|contract.read|analytics.read",
    operationId: "reporting.operations.bodSummary.get",
    method: "get",
    path: "/workbench/bod-summary",
    response: successResponse(reportingBodSummaryDataSchema),
  }),
  branchReportsSend: defineOperation({
    ...commonMetadata,
    auth: "permissions:workflow.approve|analytics.read",
    operationId: "reporting.operations.branchReports.send",
    method: "post",
    path: "/workbench/branch-reports/send",
    request: { body: reportingBranchReportSendBodySchema },
    response: successResponse(reportingBranchReportDataSchema),
  }),
});

export { reportingOperations };
