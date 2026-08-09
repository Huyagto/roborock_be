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
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    systemQuantity: z.coerce.number().int().nonnegative().optional(),
    actualQuantity: z.coerce.number().int().nonnegative(),
  })).min(1),
}).superRefine((payload, context) => {
  const productIds = payload.items.map((item) => item.productId);
  if (new Set(productIds).size !== productIds.length) {
    context.addIssue({
      code: "custom",
      path: ["items"],
      message: "Each product can only appear once in a stocktaking",
    });
  }
}).meta({ id: "InventoryStocktakingCreateBody" });

const inventoryStocktakingStatusBodySchema = z.object({
  status: z.enum([
    "COUNTING",
    "SUBMITTED",
    "STORE_REVIEWING",
    "RECOUNT_REQUIRED",
    "CONFIRMED",
    "POSTED",
    "REJECTED",
  ]),
  note: z.string().trim().max(500).optional(),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    actualQuantity: z.coerce.number().int().nonnegative(),
  })).optional(),
}).meta({ id: "InventoryStocktakingStatusBody" });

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
  decision: z.enum([
    "APPROVED",
    "ADJUSTMENT_REQUIRED",
    "ESCALATED_TO_OPS",
    "ESCALATED_TO_BOD",
  ]),
  note: z.string().trim().min(3).max(2000),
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
  inventoryStocktakingStatusBodySchema,
};
