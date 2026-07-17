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

const posSaleCreateSchema = z.object({
  branchId: z.coerce.number().int().positive(),
  customerId: z.coerce.number().int().positive().optional(),
  paymentMethod: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOMO", "VNPAY"]),
  note: z.string().trim().max(500).optional(),
  discountCode: z.string().trim().max(50).optional(),
  discountType: z.enum(["PERCENT", "FIXED"]).optional(),
  discountValue: z.coerce.number().nonnegative().optional(),
  markAsPaid: z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === "") return true;
      if (typeof value === "boolean") return value;
      return value === "true" || value === "1";
    },
    z.boolean(),
  ),
  items: z.array(
    z.object({
      productId: z.coerce.number().int().positive(),
      quantity: z.coerce.number().int().positive(),
      price: z.coerce.number().nonnegative().optional(),
    }),
  ).min(1),
});

const posOrderStatusUpdateSchema = z.object({
  status: z.enum(["PENDING_PAYMENT", "PAID", "COMPLETED", "CANCELLED"]),
});

const posOrderCancelSchema = z.object({
  reason: z.string().trim().min(3).max(500).optional(),
});

const invoiceExportQuerySchema = z.object({
  format: z.enum(["html", "pdf", "txt"]).default("pdf"),
});

const statusFilterSchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
});

const customerQuerySchema = z.object({
  search: z.string().trim().optional(),
});

const customerCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(100),
  phone: z.string().trim().min(8).max(20).optional(),
  address: z.string().trim().min(5).max(255).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "BANNED"]).default("ACTIVE"),
});

const customerUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().max(100).optional(),
  phone: z.string().trim().min(8).max(20).optional(),
  address: z.string().trim().min(5).max(255).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "BANNED"]).optional(),
}).refine(
  (payload) => Object.values(payload).some((value) => value !== undefined),
  { message: "At least one customer field must be provided" },
);

const onlineOrderStatusUpdateSchema = z.object({
  status: z.enum(["CONFIRMED", "PREPARING", "READY_TO_SHIP", "SHIPPING", "DELIVERED", "CANCELLED"]),
});

const onlineOrderDetailUpdateSchema = z.object({
  customerName: z.string().trim().min(2).max(120).optional(),
  customerPhone: z.string().trim().min(8).max(20).optional(),
  customerEmail: z.string().trim().email().max(120).optional(),
  shippingAddressLine: z.string().trim().min(5).max(255).optional(),
  note: z.string().trim().max(500).optional(),
  branchId: z.coerce.number().int().positive().optional(),
}).refine(
  (payload) => Object.values(payload).some((value) => value !== undefined),
  { message: "At least one online order field must be provided" },
);

const faultyStatusUpdateSchema = z.object({
  status: z.enum(["PENDING", "REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"]),
});

const faultyEscalationSchema = z.object({
  faultyProductId: z.coerce.number().int().positive(),
  note: z.string().trim().max(1000).optional(),
});

const customerTicketCreateSchema = z.object({
  customerId: z.coerce.number().int().positive().optional(),
  branchId: z.coerce.number().int().positive().optional(),
  orderId: z.coerce.number().int().positive().optional(),
  posOrderId: z.coerce.number().int().positive().optional(),
  orderItemId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  type: z.enum(["GENERAL", "ORDER_SUPPORT", "PRODUCT_FAULT", "WARRANTY", "FEEDBACK", "RETURN"]).default("GENERAL"),
  subject: z.string().trim().min(3).max(200).optional(),
  message: z.string().trim().min(3).max(2000).optional(),
  reason: z.string().trim().min(3).max(2000).optional(),
  note: z.string().trim().max(2000).optional(),
}).refine((payload) => Boolean(payload.subject || payload.reason), {
  message: "Subject or reason is required",
}).refine((payload) => Boolean(payload.message || payload.reason || payload.note), {
  message: "Message, reason or note is required",
}).superRefine((payload, ctx) => {
  if (!payload.posOrderId) return;
  [
    ["customerId", "Customer is required"],
    ["orderItemId", "Order item is required"],
    ["productId", "Product is required"],
  ].forEach(([field, message]) => {
    if (!payload[field]) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
    }
  });
  if (!["RETURN", "WARRANTY"].includes(payload.type)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["type"], message: "POS ticket type must be RETURN or WARRANTY" });
  }
  if (!payload.reason?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "Reason is required" });
  }
});

const customerTicketStatusUpdateSchema = z.object({
  status: z.enum(["OPEN", "SERVICE_REVIEWING", "ESCALATED_TO_TECH", "TECH_REVIEWING", "WAITING_CUSTOMER", "RESOLVED", "CLOSED", "CANCELLED"]),
  resolution: z.string().trim().max(2000).optional(),
});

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

const branchReportSendSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});

const lowStockQuerySchema = z.object({
  threshold: z.coerce.number().int().min(0).default(5),
  warehouseId: z.coerce.number().int().positive().optional(),
});

const staffSalesQuerySchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

const branchPerformanceQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(20),
});

const slowMovingInventoryQuerySchema = z.object({
  daysWithoutMovement: z.coerce.number().int().positive().default(30),
  limit: z.coerce.number().int().positive().max(200).default(50),
});

const approvalHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).default(50),
});

export {
  allocationActionSchema,
  branchPerformanceQuerySchema,
  customerQuerySchema,
  customerCreateSchema,
  customerTicketCreateSchema,
  customerTicketStatusUpdateSchema,
  customerUpdateSchema,
  faultyEscalationSchema,
  faultyStatusUpdateSchema,
  faultyCreateSchema,
  inventoryHistoryQuerySchema,
  inventoryQuerySchema,
  lowStockQuerySchema,
  onlineOrderDetailUpdateSchema,
  onlineOrderStatusUpdateSchema,
  invoiceExportQuerySchema,
  approvalHistoryQuerySchema,
  posOrderCancelSchema,
  posOrderStatusUpdateSchema,
  posSaleCreateSchema,
  procurementCreateSchema,
  procurementInternalTransferSchema,
  procurementStatusUpdateSchema,
  branchReportSendSchema,
  slowMovingInventoryQuerySchema,
  staffSalesQuerySchema,
  stocktakingStatusUpdateSchema,
  stocktakingDiscrepancyReportSchema,
  stocktakingDiscrepancyReviewSchema,
  statusFilterSchema,
  stocktakingCreateSchema,
  transferCreateSchema,
  transferDiscrepancyResolutionSchema,
  transferReceiverAssignmentSchema,
  transferStatusUpdateSchema,
  warehousePickRejectionSchema,
};
