import { z } from "zod";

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

export {
  customerCreateSchema,
  customerQuerySchema,
  customerTicketCreateSchema,
  customerTicketStatusUpdateSchema,
  customerUpdateSchema,
  onlineOrderDetailUpdateSchema,
  onlineOrderStatusUpdateSchema,
};
