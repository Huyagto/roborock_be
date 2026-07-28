import { z } from "zod";

const procurementItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
  estimatedImportPrice: z.coerce.number().nonnegative().optional(),
});

const procurementCreateSchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  supplierId: z.coerce.number().int().positive().optional(),
  note: z.string().trim().max(500).optional(),
  items: z.array(procurementItemSchema).min(1),
});

const procurementStatusUpdateSchema = z.object({
  status: z.enum([
    "SUPERVISOR_APPROVED",
    "OPS_REVIEWING",
    "WAITING_BOD_APPROVAL",
    "BOD_APPROVED",
    "REJECTED",
    "CANCELLED",
  ]),
  sourcingDecision: z.enum(["NO_SUFFICIENT_INTERNAL_STOCK"]).optional(),
  sourcingJustification: z.string().trim().max(2000).optional(),
  shortageRequestIds: z.array(z.coerce.number().int().positive()).default([]),
  rejectionReason: z.string().trim().min(3).max(1000).optional(),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().positive(),
    estimatedImportPrice: z.coerce.number().nonnegative().optional(),
  })).optional(),
}).superRefine((payload, ctx) => {
  if (payload.status === "REJECTED" && !payload.rejectionReason) {
    ctx.addIssue({ code: "custom", path: ["rejectionReason"], message: "Rejection reason is required" });
  }
});

const procurementInternalTransferSchema = z.object({
  sourceWarehouseId: z.coerce.number().int().positive(),
});

const branchReportSendSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});

export {
  branchReportSendSchema,
  procurementCreateSchema,
  procurementInternalTransferSchema,
  procurementStatusUpdateSchema,
};
