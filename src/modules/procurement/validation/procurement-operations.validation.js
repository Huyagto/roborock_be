import { z } from "zod";

const procurementIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).meta({ id: "ProcurementIdParams" });

const procurementStatusQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
}).meta({ id: "ProcurementStatusQuery" });

const procurementApprovalHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).default(50),
}).meta({ id: "ProcurementApprovalHistoryQuery" });

const procurementItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
  estimatedImportPrice:
    z.coerce.number().nonnegative().optional(),
});

const procurementCreateBodySchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  supplierId: z.coerce.number().int().positive().optional(),
  note: z.string().trim().max(500).optional(),
  items: z.array(procurementItemSchema).min(1),
}).meta({ id: "ProcurementCreateBody" });

const procurementStatusBodySchema = z.object({
  status: z.enum([
    "SUPERVISOR_APPROVED",
    "OPS_REVIEWING",
    "WAITING_BOD_APPROVAL",
    "BOD_APPROVED",
    "REJECTED",
    "CANCELLED",
  ]),
  sourcingDecision:
    z.enum(["NO_SUFFICIENT_INTERNAL_STOCK"]).optional(),
  sourcingJustification:
    z.string().trim().max(2000).optional(),
  shortageRequestIds:
    z.array(z.coerce.number().int().positive()).default([]),
  rejectionReason:
    z.string().trim().min(3).max(1000).optional(),
  items: z.array(procurementItemSchema).optional(),
}).superRefine((payload, context) => {
  if (payload.status === "REJECTED" && !payload.rejectionReason) {
    context.addIssue({
      code: "custom",
      path: ["rejectionReason"],
      message: "Rejection reason is required",
    });
  }
}).meta({ id: "ProcurementStatusBody" });

const procurementInternalTransferBodySchema = z.object({
  sourceWarehouseId: z.coerce.number().int().positive(),
}).meta({ id: "ProcurementInternalTransferBody" });

const procurementRecordSchema = z.object({
  id: z.number().int().positive(),
  status: z.string(),
}).passthrough();

const procurementListDataSchema =
  z.array(procurementRecordSchema)
    .meta({ id: "ProcurementListData" });
const procurementRecordDataSchema =
  procurementRecordSchema
    .meta({ id: "ProcurementRecordData" });
const procurementApprovalHistoryDataSchema =
  z.array(procurementRecordSchema)
    .meta({ id: "ProcurementApprovalHistoryData" });
const procurementSourcingOptionsDataSchema =
  z.object({}).passthrough()
    .meta({ id: "ProcurementSourcingOptionsData" });
const procurementInternalTransferDataSchema = z.object({
  procurementRequest: procurementRecordSchema,
  transfer: z.object({
    id: z.number().int().positive(),
    status: z.string(),
  }).passthrough(),
}).passthrough()
  .meta({ id: "ProcurementInternalTransferData" });

export {
  procurementApprovalHistoryDataSchema,
  procurementApprovalHistoryQuerySchema,
  procurementCreateBodySchema,
  procurementIdParamsSchema,
  procurementInternalTransferBodySchema,
  procurementInternalTransferDataSchema,
  procurementListDataSchema,
  procurementRecordDataSchema,
  procurementSourcingOptionsDataSchema,
  procurementStatusBodySchema,
  procurementStatusQuerySchema,
};
