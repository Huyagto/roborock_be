import { z } from "zod";

const posIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).meta({ id: "PosIdParams" });

const posStatusQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
}).meta({ id: "PosStatusQuery" });

const posSaleCreateBodySchema = z.object({
  branchId: z.coerce.number().int().positive(),
  customerId: z.coerce.number().int().positive().optional(),
  paymentMethod: z.enum([
    "CASH",
    "CARD",
    "BANK_TRANSFER",
    "MOMO",
    "VNPAY",
  ]),
  note: z.string().trim().max(500).optional(),
  discountCode: z.string().trim().max(50).optional(),
  discountType: z.enum(["PERCENT", "FIXED"]).optional(),
  discountValue: z.coerce.number().nonnegative().optional(),
  markAsPaid: z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === "") {
        return true;
      }
      if (typeof value === "boolean") return value;
      return value === "true" || value === "1";
    },
    z.boolean(),
  ),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().positive(),
    price: z.coerce.number().nonnegative().optional(),
  })).min(1),
}).meta({ id: "PosSaleCreateBody" });

const posOrderStatusBodySchema = z.object({
  status: z.enum([
    "PENDING_PAYMENT",
    "PAID",
    "COMPLETED",
    "CANCELLED",
  ]),
}).meta({ id: "PosOrderStatusBody" });

const posOrderCancelBodySchema = z.object({
  reason: z.string().trim().min(3).max(500).optional(),
}).meta({ id: "PosOrderCancelBody" });

const posInvoiceExportQuerySchema = z.object({
  format: z.enum(["html", "pdf", "txt"]).default("pdf"),
}).meta({ id: "PosInvoiceExportQuery" });

const posRecordSchema = z.object({
  id: z.number().int().positive(),
}).passthrough();

const posOrderDataSchema = posRecordSchema
  .meta({ id: "PosOrderData" });
const posOrderListDataSchema = z.array(posRecordSchema)
  .meta({ id: "PosOrderListData" });
const posInvoiceDataSchema = posRecordSchema
  .meta({ id: "PosInvoiceData" });
const posInvoiceExportDataSchema = z.unknown()
  .meta({ id: "PosInvoiceExportData" });

export {
  posIdParamsSchema,
  posInvoiceDataSchema,
  posInvoiceExportDataSchema,
  posInvoiceExportQuerySchema,
  posOrderCancelBodySchema,
  posOrderDataSchema,
  posOrderListDataSchema,
  posOrderStatusBodySchema,
  posSaleCreateBodySchema,
  posStatusQuerySchema,
};
