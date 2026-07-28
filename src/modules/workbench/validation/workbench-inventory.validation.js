import { z } from "zod";

const inventoryQuerySchema = z.object({
  warehouseId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().optional(),
});

const inventoryHistoryQuerySchema = z.object({
  warehouseId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().optional(),
  type: z.string().trim().optional(),
});

const transferItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
});

const transferCreateSchema = z.object({
  fromWarehouseId: z.coerce.number().int().positive(),
  toWarehouseId: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
  items: z.array(transferItemSchema).min(1),
});

const transferStatusUpdateSchema = z.object({
  status: z.enum(["WAITING_SOURCE_WAREHOUSE", "APPROVED", "SOURCE_WAREHOUSE_PICKING", "PARTIALLY_DISPATCHED", "DISPATCHED", "IN_TRANSIT", "DESTINATION_RECEIVING", "PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "REJECTED", "COMPLETED", "CANCELLED"]),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  note: z.string().trim().max(1000).optional(),
  issueType: z.enum(["MISSING_ITEMS", "WRONG_ITEMS", "DAMAGED_ITEMS", "OTHER"]).optional(),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().nonnegative(),
    damagedQuantity: z.coerce.number().int().nonnegative().default(0),
    missingQuantity: z.coerce.number().int().nonnegative().default(0),
    discrepancyNote: z.string().trim().max(1000).optional(),
  })).optional(),
}).superRefine((payload, ctx) => {
  if (payload.status === "REJECTED" && (!payload.note || payload.note.trim().length < 3)) {
    ctx.addIssue({ code: "custom", path: ["note"], message: "Rejection reason must contain at least 3 characters" });
  }
  if (payload.status === "DISCREPANCY_REPORTED" && (!payload.note || payload.note.trim().length < 3)) {
    ctx.addIssue({ code: "custom", path: ["note"], message: "Issue reason must contain at least 3 characters" });
  }
});

const transferReceiverAssignmentSchema = z.object({
  warehouseStaffId: z.coerce.number().int().positive(),
});

const transferDiscrepancyResolutionSchema = z.object({
  resolutionType: z.enum(["WRITE_OFF_LOSS", "RECEIVE_FOUND", "RETURN_TO_SOURCE"]),
  resolution: z.string().trim().min(5).max(1000),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().positive(),
  })).min(1),
});

const allocationActionSchema = z.object({
  action: z.enum(["CONFIRM", "CANCEL"]),
  note: z.string().trim().max(500).optional(),
});

const stocktakingCreateSchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
  items: z.array(
    z.object({
      productId: z.coerce.number().int().positive(),
      systemQuantity: z.coerce.number().int().nonnegative().optional(),
      actualQuantity: z.coerce.number().int().nonnegative(),
    }),
  ).min(1),
}).superRefine((payload, ctx) => {
  const productIds = payload.items.map((item) => item.productId);
  if (new Set(productIds).size !== productIds.length) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "Each product can only appear once in a stocktaking" });
  }
});

const warehousePickRejectionSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
});

const faultyCreateSchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3).max(1000),
});

const faultyStatusUpdateSchema = z.object({
  status: z.enum(["PENDING", "REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"]),
});

const faultyEscalationSchema = z.object({
  faultyProductId: z.coerce.number().int().positive(),
  note: z.string().trim().max(1000).optional(),
});

const stocktakingStatusUpdateSchema = z.object({
  status: z.enum(["COUNTING", "SUBMITTED", "STORE_REVIEWING", "RECOUNT_REQUIRED", "CONFIRMED", "POSTED", "REJECTED"]),
  note: z.string().trim().max(500).optional(),
  items: z.array(
    z.object({
      productId: z.coerce.number().int().positive(),
      actualQuantity: z.coerce.number().int().nonnegative(),
    }),
  ).optional(),
});

const stocktakingDiscrepancyReportSchema = z.object({
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  note: z.string().trim().min(3).max(2000),
});

const stocktakingDiscrepancyReviewSchema = z.object({
  decision: z.enum(["APPROVED", "ADJUSTMENT_REQUIRED", "ESCALATED_TO_OPS", "ESCALATED_TO_BOD"]),
  note: z.string().trim().min(3).max(2000),
});

const lowStockQuerySchema = z.object({
  threshold: z.coerce.number().int().min(0).default(5),
  warehouseId: z.coerce.number().int().positive().optional(),
});

export {
  allocationActionSchema,
  faultyCreateSchema,
  faultyEscalationSchema,
  faultyStatusUpdateSchema,
  inventoryHistoryQuerySchema,
  inventoryQuerySchema,
  lowStockQuerySchema,
  stocktakingCreateSchema,
  stocktakingDiscrepancyReportSchema,
  stocktakingDiscrepancyReviewSchema,
  stocktakingStatusUpdateSchema,
  transferCreateSchema,
  transferDiscrepancyResolutionSchema,
  transferReceiverAssignmentSchema,
  transferStatusUpdateSchema,
  warehousePickRejectionSchema,
};
