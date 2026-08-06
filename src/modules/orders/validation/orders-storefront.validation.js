import { z } from "zod";
import { numberLike } from "@/shared/validation/coercion.js";

const ordersStorefrontListQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(50).default(3)),
  status: z.string().trim().optional(),
  search: z.string().trim().optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
}).meta({ id: "OrdersStorefrontListQuery" });

const ordersStorefrontIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).meta({ id: "OrdersStorefrontIdParams" });

const ordersStorefrontCreateBodySchema = z.object({
  paymentMethod: z.enum(["COD", "ZALOPAY", "VNPAY"]),
  codDepositProvider: z.enum(["ZALOPAY", "VNPAY"]).optional(),
  shipping: z.object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(8).max(20),
    email: z
      .string()
      .trim()
      .email()
      .max(100)
      .optional()
      .or(z.literal("")),
    address: z.string().trim().min(5).max(500),
    provinceId: numberLike(z.number().int().positive().optional()),
    provinceName: z.string().trim().max(120).optional(),
    districtId: numberLike(z.number().int().positive().optional()),
    districtName: z.string().trim().max(100).optional(),
    wardCode: z.string().trim().min(1).max(20).optional(),
    wardName: z.string().trim().max(100).optional(),
    latitude: numberLike(z.number().min(-90).max(90).optional()),
    longitude: numberLike(z.number().min(-180).max(180).optional()),
  }),
  note: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().int().positive(),
      }),
    )
    .min(1),
}).superRefine((payload, context) => {
  if (payload.paymentMethod === "COD" && !payload.codDepositProvider) {
    context.addIssue({ code: "custom", path: ["codDepositProvider"], message: "COD orders require an online deposit provider" });
  }
}).meta({ id: "OrdersStorefrontCreateBody" });

const nullableStringSchema = z.string().nullable().optional();

const ordersStorefrontBranchSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
}).passthrough();

const ordersStorefrontProductImageSchema = z.object({
  imageUrl: z.string(),
}).passthrough();

const ordersStorefrontProductSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  sku: z.string(),
  thumbnail: nullableStringSchema,
  images: z.array(ordersStorefrontProductImageSchema).optional(),
}).passthrough();

const ordersStorefrontItemSchema = z.object({
  id: z.number().int().positive(),
  quantity: z.number().int().positive(),
  price: z.number(),
  product: ordersStorefrontProductSchema,
}).passthrough();

const ordersStorefrontPaymentSchema = z.object({
  id: z.number().int().positive(),
  method: z.string(),
  amount: z.number(),
  status: z.string(),
  purpose: z.string().optional(),
}).passthrough();

const ordersStorefrontSummarySchema = z.object({
  id: z.number().int().positive(),
  code: z.string(),
  status: z.string(),
  paymentMethod: z.string(),
  totalAmount: z.number(),
  shippingFee: z.number(),
  depositAmount: z.number().default(0),
  codAmountDue: z.number().default(0),
  depositStatus: z.string().default("NOT_REQUIRED"),
  codDepositProvider: z.string().nullable().optional(),
  shippingAddress: z.string(),
  createdAt: z.any(),
  branch: ordersStorefrontBranchSchema.nullable().optional(),
  items: z.array(ordersStorefrontItemSchema),
}).passthrough();

const ordersStorefrontDetailDataSchema = ordersStorefrontSummarySchema.extend({
  shippingProvider: nullableStringSchema,
  shippingOrderCode: nullableStringSchema,
  trackingUrl: nullableStringSchema,
  payments: z.array(ordersStorefrontPaymentSchema),
}).passthrough().meta({ id: "OrdersStorefrontDetailData" });

const ordersStorefrontCreateDataSchema =
  ordersStorefrontDetailDataSchema.extend({
    branchId: z.number().int().positive(),
    note: nullableStringSchema,
    customer: z.object({
      id: z.number().int().positive(),
      fullName: nullableStringSchema,
      email: nullableStringSchema,
    }).passthrough(),
  }).passthrough().meta({ id: "OrdersStorefrontCreateData" });

const ordersStorefrontListDataSchema = z.object({
  items: z.array(ordersStorefrontSummarySchema),
  total: z.number().int().nonnegative(),
}).passthrough().meta({ id: "OrdersStorefrontListData" });

export {
  ordersStorefrontCreateBodySchema,
  ordersStorefrontCreateDataSchema,
  ordersStorefrontDetailDataSchema,
  ordersStorefrontIdParamsSchema,
  ordersStorefrontListDataSchema,
  ordersStorefrontListQuerySchema,
};
