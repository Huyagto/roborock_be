import { z } from "zod";

const inventoryIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).meta({ id: "InventoryIdParams" });

const inventoryPickParamsSchema = z.object({
  type: z.enum(["pos", "online"]),
  id: z.coerce.number().int().positive(),
}).meta({ id: "InventoryPickParams" });

const inventoryPickCompleteBodySchema = z.object({
  evidenceUrl: z.string().trim().url().max(1000),
  items: z.array(z.object({
    itemId: z.coerce.number().int().positive(),
    serialNumbers: z.array(z.string().trim().min(1).max(160)).min(1).max(500),
  })).min(1).max(200),
}).meta({ id: "InventoryPickCompleteBody" });

const inventoryStatusQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
}).meta({ id: "InventoryStatusQuery" });

const inventoryStockQuerySchema = z.object({
  warehouseId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().optional(),
}).meta({ id: "InventoryStockQuery" });

const inventoryHistoryQuerySchema = z.object({
  warehouseId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().optional(),
  type: z.string().trim().optional(),
}).meta({ id: "InventoryHistoryQuery" });

const inventoryLowStockQuerySchema = z.object({
  threshold: z.coerce.number().int().min(0).default(5),
  warehouseId: z.coerce.number().int().positive().optional(),
}).meta({ id: "InventoryLowStockQuery" });

const inventoryAllocationActionBodySchema = z.object({
  action: z.enum(["CONFIRM", "CANCEL"]),
  note: z.string().trim().max(500).optional(),
}).meta({ id: "InventoryAllocationActionBody" });

const inventoryStocktakingCreateBodySchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
}).meta({ id: "InventoryStocktakingCreateBody" });

const inventoryStocktakingStatusBodySchema = z.object({
  status: z.enum(["COUNTING", "SUBMITTED", "REJECTED"]),
  note: z.string().trim().max(500).optional(),
}).superRefine((payload, context) => {
  if (payload.status === "REJECTED" && (!payload.note || payload.note.length < 3)) {
    context.addIssue({
      code: "custom",
      path: ["note"],
      message: "Vui lòng nhập lý do hủy phiếu kiểm kê ít nhất 3 ký tự",
    });
  }
}).meta({ id: "InventoryStocktakingStatusBody" });

const inventoryStocktakingItemsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
  search: z.string().trim().max(120).optional(),
  filter: z.enum([
    "ALL",
    "UNCHECKED",
    "CHECKED",
    "MATCHED",
    "DISCREPANCY",
    "SHORTAGE",
    "EXCESS",
    "RECOUNT_REQUIRED",
  ]).default("ALL"),
}).meta({ id: "InventoryStocktakingItemsQuery" });

const inventoryStocktakingItemsSaveBodySchema = z.object({
  items: z.array(z.object({
    itemId: z.coerce.number().int().positive(),
    actualQuantity: z.coerce.number().int().nonnegative(),
    note: z.string().trim().max(500).optional(),
    version: z.coerce.number().int().positive(),
  })).min(1).max(50),
}).superRefine((payload, context) => {
  const itemIds = payload.items.map((item) => item.itemId);
  if (new Set(itemIds).size !== itemIds.length) {
    context.addIssue({
      code: "custom",
      path: ["items"],
      message: "Mỗi dòng kiểm kê chỉ được gửi một lần trong cùng yêu cầu",
    });
  }
}).meta({ id: "InventoryStocktakingItemsSaveBody" });

const inventoryFaultyCreateBodySchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3).max(1000),
}).meta({ id: "InventoryFaultyCreateBody" });

const inventoryFaultyStatusBodySchema = z.object({
  status: z.enum([
    "PENDING",
    "REPAIRING",
    "WARRANTY",
    "DISPOSAL",
    "DESTROYED",
    "RESOLVED",
  ]),
}).meta({ id: "InventoryFaultyStatusBody" });

const inventoryFaultyEscalationBodySchema = z.object({
  faultyProductId: z.coerce.number().int().positive(),
  note: z.string().trim().max(1000).optional(),
}).meta({ id: "InventoryFaultyEscalationBody" });

const inventoryDiscrepancyReportBodySchema = z.object({
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"])
    .default("MEDIUM"),
  note: z.string().trim().min(3).max(2000),
}).meta({ id: "InventoryDiscrepancyReportBody" });

const inventoryDiscrepancyReviewBodySchema = z.object({
  itemId: z.coerce.number().int().positive(),
  decision: z.enum(["CONFIRM", "RECOUNT"]),
  note: z.string().trim().min(3).max(500),
  version: z.coerce.number().int().positive(),
}).meta({ id: "InventoryDiscrepancyReviewBody" });

const inventoryPickRejectionBodySchema = z.object({
  reason: z.string().trim().min(3).max(1000),
}).meta({ id: "InventoryPickRejectionBody" });

const inventoryRecordSchema = z.object({
  id: z.number().int().positive(),
}).passthrough();
const inventoryListDataSchema = z.array(inventoryRecordSchema)
  .meta({ id: "InventoryListData" });
const inventoryRecordDataSchema = inventoryRecordSchema
  .meta({ id: "InventoryRecordData" });
const inventoryStocktakingItemsDataSchema = z.object({
  stocktaking: inventoryRecordSchema,
  items: z.array(inventoryRecordSchema),
  pagination: z.object({
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    totalItems: z.number().int().nonnegative(),
    totalPages: z.number().int().positive(),
  }),
}).passthrough().meta({ id: "InventoryStocktakingItemsData" });
const inventoryStocktakingItemsSaveDataSchema = z.object({
  stocktaking: inventoryRecordSchema,
  items: z.array(inventoryRecordSchema),
}).passthrough().meta({ id: "InventoryStocktakingItemsSaveData" });
const inventoryImportReceiptsDataSchema = z.object({
  items: z.array(inventoryRecordSchema),
  suppliers: z.array(inventoryRecordSchema),
}).passthrough().meta({ id: "InventoryImportReceiptsData" });
const inventoryEvidenceUploadDataSchema = z.object({
  url: z.string().url(),
  fileName: z.string(),
  uploadedBy: z.number().int().positive(),
}).meta({ id: "InventoryEvidenceUploadData" });

export {
  inventoryAllocationActionBodySchema,
  inventoryDiscrepancyReportBodySchema,
  inventoryDiscrepancyReviewBodySchema,
  inventoryEvidenceUploadDataSchema,
  inventoryFaultyCreateBodySchema,
  inventoryFaultyEscalationBodySchema,
  inventoryFaultyStatusBodySchema,
  inventoryHistoryQuerySchema,
  inventoryIdParamsSchema,
  inventoryImportReceiptsDataSchema,
  inventoryListDataSchema,
  inventoryLowStockQuerySchema,
  inventoryPickCompleteBodySchema,
  inventoryPickParamsSchema,
  inventoryPickRejectionBodySchema,
  inventoryRecordDataSchema,
  inventoryStatusQuerySchema,
  inventoryStockQuerySchema,
  inventoryStocktakingCreateBodySchema,
  inventoryStocktakingItemsDataSchema,
  inventoryStocktakingItemsQuerySchema,
  inventoryStocktakingItemsSaveBodySchema,
  inventoryStocktakingItemsSaveDataSchema,
  inventoryStocktakingStatusBodySchema,
};
