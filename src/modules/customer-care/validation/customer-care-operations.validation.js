import { z } from "zod";

const customerCareIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).meta({ id: "CustomerCareIdParams" });

const customerCareStatusQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
}).meta({ id: "CustomerCareStatusQuery" });

const customerCareCustomerQuerySchema = z.object({
  search: z.string().trim().optional(),
}).meta({ id: "CustomerCareCustomerQuery" });

const customerCareCustomerCreateBodySchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(100),
  phone: z.string().trim().min(8).max(20).optional(),
  address: z.string().trim().min(5).max(255).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "BANNED"])
    .default("ACTIVE"),
}).meta({ id: "CustomerCareCustomerCreateBody" });

const customerCareCustomerUpdateBodySchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().max(100).optional(),
  phone: z.string().trim().min(8).max(20).optional(),
  address: z.string().trim().min(5).max(255).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "BANNED"]).optional(),
}).refine(
  (payload) =>
    Object.values(payload).some((value) => value !== undefined),
  { message: "At least one customer field must be provided" },
).meta({ id: "CustomerCareCustomerUpdateBody" });

const customerCareOnlineOrderStatusBodySchema = z.object({
  status: z.enum([
    "CONFIRMED",
    "PREPARING",
    "READY_TO_SHIP",
    "SHIPPING",
    "DELIVERED",
    "DELIVERY_FAILED",
    "RETURNING_TO_WAREHOUSE",
    "RETURNED_TO_WAREHOUSE",
    "DEPOSIT_REVIEW",
    "CANCELLED",
  ]),
  failureReason: z.string().trim().min(3).max(500).optional(),
  outboundShippingCost: z.coerce.number().min(0).optional(),
  returnShippingCost: z.coerce.number().min(0).optional(),
  depositForfeitedAmount: z.coerce.number().min(0).optional(),
  depositRefundedAmount: z.coerce.number().min(0).optional(),
  decisionNote: z.string().trim().min(3).max(500).optional(),
}).superRefine((payload, context) => {
  if (payload.status === "DELIVERY_FAILED" && !payload.failureReason) {
    context.addIssue({ code: "custom", path: ["failureReason"], message: "Delivery failure reason is required" });
  }
  if (payload.status === "CANCELLED" && (payload.depositForfeitedAmount !== undefined || payload.depositRefundedAmount !== undefined) && !payload.decisionNote) {
    context.addIssue({ code: "custom", path: ["decisionNote"], message: "Deposit decision note is required" });
  }
}).meta({ id: "CustomerCareOnlineOrderStatusBody" });

const customerCareOnlineOrderDetailsBodySchema = z.object({
  customerName: z.string().trim().min(2).max(120).optional(),
  customerPhone: z.string().trim().min(8).max(20).optional(),
  customerEmail: z.string().trim().email().max(120).optional(),
  shippingAddressLine: z.string().trim().min(5).max(255).optional(),
  note: z.string().trim().max(500).optional(),
  branchId: z.coerce.number().int().positive().optional(),
}).refine(
  (payload) =>
    Object.values(payload).some((value) => value !== undefined),
  { message: "At least one online order field must be provided" },
).meta({ id: "CustomerCareOnlineOrderDetailsBody" });

const customerCareTicketCreateBodySchema = z.object({
  customerId: z.coerce.number().int().positive().optional(),
  branchId: z.coerce.number().int().positive().optional(),
  orderId: z.coerce.number().int().positive().optional(),
  posOrderId: z.coerce.number().int().positive().optional(),
  orderItemId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  type: z.enum([
    "GENERAL",
    "ORDER_SUPPORT",
    "PRODUCT_FAULT",
    "WARRANTY",
    "FEEDBACK",
    "RETURN",
  ]).default("GENERAL"),
  subject: z.string().trim().min(3).max(200).optional(),
  message: z.string().trim().min(3).max(2000).optional(),
  reason: z.string().trim().min(3).max(2000).optional(),
  note: z.string().trim().max(2000).optional(),
}).refine(
  (payload) => Boolean(payload.subject || payload.reason),
  { message: "Subject or reason is required" },
).refine(
  (payload) =>
    Boolean(payload.message || payload.reason || payload.note),
  { message: "Message, reason or note is required" },
).superRefine((payload, context) => {
  if (!payload.posOrderId) return;
  [
    ["customerId", "Customer is required"],
    ["orderItemId", "Order item is required"],
    ["productId", "Product is required"],
  ].forEach(([field, message]) => {
    if (!payload[field]) {
      context.addIssue({
        code: "custom",
        path: [field],
        message,
      });
    }
  });
  if (!["RETURN", "WARRANTY"].includes(payload.type)) {
    context.addIssue({
      code: "custom",
      path: ["type"],
      message: "POS ticket type must be RETURN or WARRANTY",
    });
  }
  if (!payload.reason?.trim()) {
    context.addIssue({
      code: "custom",
      path: ["reason"],
      message: "Reason is required",
    });
  }
}).meta({ id: "CustomerCareTicketCreateBody" });

const customerCareTicketStatusBodySchema = z.object({
  status: z.enum([
    "OPEN",
    "SERVICE_REVIEWING",
    "ESCALATED_TO_TECH",
    "TECH_REVIEWING",
    "WAITING_CUSTOMER",
    "RESOLVED",
    "CLOSED",
    "CANCELLED",
  ]),
  resolution: z.string().trim().max(2000).optional(),
}).meta({ id: "CustomerCareTicketStatusBody" });

const customerCareRecordSchema = z.object({
  id: z.number().int().positive(),
}).passthrough();

const customerCareOnlineOrderDataSchema =
  customerCareRecordSchema.meta({
    id: "CustomerCareOnlineOrderData",
  });
const customerCareOnlineOrderListDataSchema = z
  .array(customerCareRecordSchema)
  .meta({ id: "CustomerCareOnlineOrderListData" });
const customerCareCustomerDataSchema =
  customerCareRecordSchema.meta({
    id: "CustomerCareCustomerData",
  });
const customerCareCustomerListDataSchema = z
  .array(customerCareRecordSchema)
  .meta({ id: "CustomerCareCustomerListData" });
const customerCareHistoryDataSchema =
  customerCareRecordSchema.meta({
    id: "CustomerCareHistoryData",
  });
const customerCareTicketDataSchema =
  customerCareRecordSchema.meta({
    id: "CustomerCareTicketData",
  });
const customerCareTicketListDataSchema = z
  .array(customerCareRecordSchema)
  .meta({ id: "CustomerCareTicketListData" });

export {
  customerCareCustomerCreateBodySchema,
  customerCareCustomerDataSchema,
  customerCareCustomerListDataSchema,
  customerCareCustomerQuerySchema,
  customerCareCustomerUpdateBodySchema,
  customerCareHistoryDataSchema,
  customerCareIdParamsSchema,
  customerCareOnlineOrderDataSchema,
  customerCareOnlineOrderDetailsBodySchema,
  customerCareOnlineOrderListDataSchema,
  customerCareOnlineOrderStatusBodySchema,
  customerCareStatusQuerySchema,
  customerCareTicketCreateBodySchema,
  customerCareTicketDataSchema,
  customerCareTicketListDataSchema,
  customerCareTicketStatusBodySchema,
};
