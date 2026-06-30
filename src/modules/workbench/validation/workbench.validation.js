import { z } from "zod";

const inventoryQuerySchema = z.object({
  warehouseId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().optional(),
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
  status: z.enum(["APPROVED", "REJECTED", "COMPLETED", "CANCELLED"]),
});

const importReceiptCreateSchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  supplierId: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
  items: z.array(
    z.object({
      productId: z.coerce.number().int().positive(),
      quantity: z.coerce.number().int().positive(),
      importPrice: z.coerce.number().nonnegative().optional(),
    }),
  ).min(1),
});

const stocktakingCreateSchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
  items: z.array(
    z.object({
      productId: z.coerce.number().int().positive(),
      systemQuantity: z.coerce.number().int().nonnegative(),
      actualQuantity: z.coerce.number().int().nonnegative(),
    }),
  ).min(1),
});

const faultyCreateSchema = z.object({
  warehouseId: z.coerce.number().int().positive(),
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3).max(1000),
});

const posSaleCreateSchema = z.object({
  branchId: z.coerce.number().int().positive(),
  shiftId: z.coerce.number().int().positive(),
  paymentMethod: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOMO", "VNPAY"]),
  note: z.string().trim().max(500).optional(),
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

const statusFilterSchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
});

const customerQuerySchema = z.object({
  search: z.string().trim().optional(),
});

const onlineOrderStatusUpdateSchema = z.object({
  status: z.enum(["CONFIRMED", "PREPARING", "READY_TO_SHIP", "SHIPPING", "DELIVERED", "CANCELLED"]),
});

const faultyStatusUpdateSchema = z.object({
  status: z.enum(["PENDING", "REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"]),
});

const customerTicketCreateSchema = z.object({
  customerId: z.coerce.number().int().positive().optional(),
  branchId: z.coerce.number().int().positive().optional(),
  orderId: z.coerce.number().int().positive().optional(),
  posOrderId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  type: z.enum(["GENERAL", "ORDER_SUPPORT", "PRODUCT_FAULT", "WARRANTY", "FEEDBACK"]).default("GENERAL"),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(3).max(2000),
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
    "COMPLETED",
    "CANCELLED",
  ]),
});

const shiftOpenSchema = z.object({
  branchId: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(100),
});

export {
  customerQuerySchema,
  customerTicketCreateSchema,
  customerTicketStatusUpdateSchema,
  faultyStatusUpdateSchema,
  faultyCreateSchema,
  importReceiptCreateSchema,
  inventoryQuerySchema,
  onlineOrderStatusUpdateSchema,
  posOrderStatusUpdateSchema,
  posSaleCreateSchema,
  procurementCreateSchema,
  procurementStatusUpdateSchema,
  shiftOpenSchema,
  statusFilterSchema,
  stocktakingCreateSchema,
  transferCreateSchema,
  transferStatusUpdateSchema,
};
