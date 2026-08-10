import { z } from "zod";
export const listSchema = z.object({
  status: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  receiptItems: z.stringbool().default(false),
});
export const actionSchema = z.object({ supplierOrderCode: z.string().trim().max(100).optional(), expectedAt: z.coerce.date().optional(), note: z.string().trim().max(1000).optional() });
export const receiptSchema = z.object({
  note: z.string().trim().max(1000).optional(),
  supplierInvoiceNumber: z.string().trim().max(120).optional(),
  supplierInvoiceDate: z.coerce.date().optional(),
  shippingCost: z.coerce.number().nonnegative().default(0),
  otherCost: z.coerce.number().nonnegative().default(0),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(), receivedQuantity: z.coerce.number().int().nonnegative(), acceptedQuantity: z.coerce.number().int().nonnegative(), rejectedQuantity: z.coerce.number().int().nonnegative().default(0), importPrice: z.coerce.number().nonnegative(),
    lotNumber: z.string().trim().max(120).optional(),
    serialNumbers: z.array(z.string().trim().min(1).max(160)).max(500).default([]),
  }).superRefine((item, ctx) => { if (item.serialNumbers.length > item.acceptedQuantity) ctx.addIssue({ code: "custom", message: "Serial count cannot exceed accepted quantity", path: ["serialNumbers"] }); })).min(1),
});
export const evidenceSchema = z.object({ type: z.string().trim().min(2).max(80), url: z.string().trim().url().max(1000) });
export const receiptActionSchema = z.object({ reason: z.string().trim().max(1000).optional(), items: z.array(z.object({ itemId: z.coerce.number().int().positive(), serialNumbers: z.array(z.string().trim().min(1).max(160)).max(500) })).max(200).optional() });
export const receiptAssignmentSchema = z.object({ warehouseStaffId: z.coerce.number().int().positive() });
