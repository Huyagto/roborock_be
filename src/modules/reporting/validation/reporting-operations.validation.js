import { z } from "zod";

const reportingStaffSalesQuerySchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).default(20),
}).meta({ id: "ReportingStaffSalesQuery" });

const reportingBranchPerformanceQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(20),
}).meta({ id: "ReportingBranchPerformanceQuery" });

const reportingSlowMovingInventoryQuerySchema = z.object({
  daysWithoutMovement: z.coerce.number().int().positive().default(30),
  limit: z.coerce.number().int().positive().max(200).default(50),
}).meta({ id: "ReportingSlowMovingInventoryQuery" });

const reportingApprovalHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).default(50),
}).meta({ id: "ReportingApprovalHistoryQuery" });

const reportingBranchReportSendBodySchema = z.object({
  note: z.string().trim().max(1000).optional(),
}).meta({ id: "ReportingBranchReportSendBody" });

const nullableStringSchema = z.string().nullable().optional();
const branchSummarySchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
}).passthrough();

const reportingStaffSaleSchema = z.object({
  staffId: z.number().int().positive(),
  staffName: nullableStringSchema,
  email: nullableStringSchema,
  branch: branchSummarySchema.nullable().optional(),
  totalOrders: z.number().int().nonnegative(),
  totalUnits: z.number().int().nonnegative(),
  totalRevenue: z.number(),
  lastOrderAt: z.any(),
}).passthrough();

const reportingStaffSalesDataSchema = z.array(reportingStaffSaleSchema).meta({
  id: "ReportingStaffSalesData",
});

const reportingBranchPerformanceSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  posRevenue: z.number(),
  onlineRevenue: z.number(),
  posOrders: z.number().int().nonnegative(),
  onlineOrders: z.number().int().nonnegative(),
  pendingOnlineOrders: z.number().int().nonnegative(),
  faultyCases: z.number().int().nonnegative(),
  openFaultyCases: z.number().int().nonnegative(),
  availableUnits: z.number().int(),
  faultyUnits: z.number().int(),
}).passthrough();

const reportingBranchPerformanceDataSchema = z
  .array(reportingBranchPerformanceSchema)
  .meta({ id: "ReportingBranchPerformanceData" });

const reportingSlowMovingInventoryItemSchema = z.object({
  id: z.number().int().positive(),
  availableQuantity: z.number().int(),
  warehouse: z.object({
    id: z.number().int().positive(),
    name: z.string(),
  }).passthrough(),
  product: z.object({
    id: z.number().int().positive(),
    name: z.string(),
    sku: z.string(),
  }).passthrough(),
  lastMovementAt: z.any(),
  staleDays: z.number().int().nonnegative(),
}).passthrough();

const reportingSlowMovingInventoryDataSchema = z
  .array(reportingSlowMovingInventoryItemSchema)
  .meta({ id: "ReportingSlowMovingInventoryData" });

const reportingFaultyProductAnalyticsDataSchema = z.object({
  totalCases: z.number().int().nonnegative(),
  totalUnits: z.number().int().nonnegative(),
  byStatus: z.record(z.string(), z.number()),
  topProducts: z.array(z.object({
    product: z.object({
      id: z.number().int().positive(),
      name: z.string(),
      sku: z.string(),
    }).passthrough(),
    totalQuantity: z.number().int().nonnegative(),
    cases: z.number().int().nonnegative(),
    latestCaseAt: z.any(),
  }).passthrough()),
}).passthrough().meta({ id: "ReportingFaultyProductAnalyticsData" });

const reportingFaultyDecisionHistoryDataSchema = z.array(z.object({
  id: z.number().int().positive(),
  quantity: z.number().int().positive(),
  status: z.string(),
  decisionHistory: z.array(z.object({
    step: z.string(),
    at: z.any(),
  }).passthrough()),
}).passthrough()).meta({ id: "ReportingFaultyDecisionHistoryData" });

const reportingBodSummaryDataSchema = z.object({
  customers: z.number().int().nonnegative(),
  leads: z.number().int().nonnegative(),
  revenue: z.number(),
  cancelled: z.number().int().nonnegative(),
  latestOrders: z.array(z.object({
    id: z.number().int().positive(),
    status: z.string(),
    totalAmount: z.number(),
  }).passthrough()),
}).passthrough().meta({ id: "ReportingBodSummaryData" });

const reportingBranchReportDataSchema = z.object({
  branch: branchSummarySchema,
  sentAt: z.string(),
  note: z.string(),
  summary: z.object({
    branchName: z.string(),
    posRevenue: z.number(),
    onlineRevenue: z.number(),
    posOrders: z.number().int().nonnegative(),
    onlineOrders: z.number().int().nonnegative(),
    faultyProducts: z.number().int().nonnegative(),
    pendingTransfers: z.number().int().nonnegative(),
    stocktakingDrafts: z.number().int().nonnegative(),
    submittedStocktakings: z.number().int().nonnegative(),
    orderStatusCounts: z.record(z.string(), z.number().int().nonnegative()),
  }).passthrough(),
}).passthrough().nullable().meta({ id: "ReportingBranchReportData" });

export {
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
};
