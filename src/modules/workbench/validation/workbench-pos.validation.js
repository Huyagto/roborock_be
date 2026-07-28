import { z } from "zod";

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

export {
  invoiceExportQuerySchema,
  posOrderCancelSchema,
  posOrderStatusUpdateSchema,
  posSaleCreateSchema,
};
