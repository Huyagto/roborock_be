import { z } from "zod";

const transferStatusFilterSchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
}).meta({ id: "TransfersStatusFilterQuery" });

const transferIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).meta({ id: "TransfersIdParams" });

const transferDiscrepancyParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  discrepancyId: z.coerce.number().int().positive(),
}).meta({ id: "TransfersDiscrepancyParams" });

const transferItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
});

const transferCreateBodySchema = z.object({
  fromWarehouseId: z.coerce.number().int().positive(),
  toWarehouseId: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
  items: z.array(transferItemSchema).min(1),
}).meta({ id: "TransfersCreateBody" });

const transferStatusBodySchema = z.object({
  status: z.enum([
    "WAITING_SOURCE_WAREHOUSE",
    "APPROVED",
    "SOURCE_WAREHOUSE_PICKING",
    "PARTIALLY_DISPATCHED",
    "DISPATCHED",
    "IN_TRANSIT",
    "DESTINATION_RECEIVING",
    "PARTIALLY_RECEIVED",
    "DISCREPANCY_REPORTED",
    "REJECTED",
    "COMPLETED",
    "CANCELLED",
  ]),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  note: z.string().trim().max(1000).optional(),
  evidenceUrl: z.string().trim().url().max(1000).optional(),
  issueType: z.enum([
    "MISSING_ITEMS",
    "WRONG_ITEMS",
    "DAMAGED_ITEMS",
    "OTHER",
  ]).optional(),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().nonnegative(),
    damagedQuantity: z.coerce.number().int().nonnegative().default(0),
    missingQuantity: z.coerce.number().int().nonnegative().default(0),
    discrepancyNote: z.string().trim().max(1000).optional(),
  })).optional(),
}).superRefine((payload, context) => {
  if (
    payload.status === "REJECTED" &&
    (!payload.note || payload.note.trim().length < 3)
  ) {
    context.addIssue({
      code: "custom",
      path: ["note"],
      message: "Rejection reason must contain at least 3 characters",
    });
  }
  if (
    payload.status === "DISCREPANCY_REPORTED" &&
    (!payload.note || payload.note.trim().length < 3)
  ) {
    context.addIssue({
      code: "custom",
      path: ["note"],
      message: "Issue reason must contain at least 3 characters",
    });
  }
  if (
    [
      "PARTIALLY_DISPATCHED",
      "DISPATCHED",
      "PARTIALLY_RECEIVED",
      "DISCREPANCY_REPORTED",
      "COMPLETED",
    ].includes(payload.status) &&
    !payload.evidenceUrl
  ) {
    context.addIssue({
      code: "custom",
      path: ["evidenceUrl"],
      message: "Ảnh minh chứng giao nhận là bắt buộc",
    });
  }
}).meta({ id: "TransfersStatusBody" });

const transferReceiverAssignmentBodySchema = z.object({
  warehouseStaffId: z.coerce.number().int().positive(),
}).meta({ id: "TransfersReceiverAssignmentBody" });

const transferDiscrepancyResolutionBodySchema = z.object({
  resolutionType: z.enum([
    "WRITE_OFF_LOSS",
    "RECEIVE_FOUND",
    "RETURN_TO_SOURCE",
  ]),
  resolution: z.string().trim().min(5).max(1000),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().positive(),
  })).min(1),
}).meta({ id: "TransfersDiscrepancyResolutionBody" });

const transferRecordSchema = z.object({
  id: z.number().int().positive(),
  status: z.string(),
}).passthrough();

const transfersListDataSchema = z.array(transferRecordSchema)
  .meta({ id: "TransfersListData" });
const transferDetailDataSchema = transferRecordSchema
  .meta({ id: "TransfersDetailData" });
const transferReceiverOptionsDataSchema = z.array(z.object({
  id: z.number().int().positive(),
  fullName: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
}).passthrough()).meta({ id: "TransfersReceiverOptionsData" });
const transferDiscrepancyDataSchema = z.object({
  id: z.number().int().positive(),
  status: z.string(),
}).passthrough().meta({ id: "TransfersDiscrepancyData" });

export {
  transferCreateBodySchema,
  transferDetailDataSchema,
  transferDiscrepancyDataSchema,
  transferDiscrepancyParamsSchema,
  transferDiscrepancyResolutionBodySchema,
  transferIdParamsSchema,
  transferReceiverAssignmentBodySchema,
  transferReceiverOptionsDataSchema,
  transfersListDataSchema,
  transferStatusBodySchema,
  transferStatusFilterSchema,
};
