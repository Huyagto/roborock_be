import { z } from "zod";

const zalopayCreateSchema = z.object({
  orderId: z.union([z.string().trim().min(1).max(100), z.number().int().nonnegative()]),
  amount: z.coerce.number().int().positive(),
  purpose: z.enum(["SALE", "COD_DEPOSIT"]).default("SALE"),
  description: z.string().trim().min(1).max(255).optional(),
}).meta({ id: "PaymentCreateBody" });

const vnpayCreateSchema = zalopayCreateSchema;
const reconciliationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
}).meta({ id: "PaymentReconciliationBody" });

const zalopayCallbackBodySchema = z.object({
  data: z.string().optional(),
  mac: z.string().optional(),
}).passthrough().meta({ id: "PaymentZaloPayCallbackBody" });

const vnpayCallbackQuerySchema = z.object({}).passthrough().meta({
  id: "PaymentVnpayCallbackQuery",
});

const reconciliationRunsQuerySchema = z.object({
  limit: z.union([z.string(), z.number()]).optional(),
}).passthrough().meta({ id: "PaymentReconciliationRunsQuery" });

const paymentIdentifierSchema = z.union([
  z.number().int().positive(),
  z.string().trim().min(1),
]);

const zalopayCreateDataSchema = z.object({
  orderUrl: z.string().min(1),
  appTransId: z.string().min(1),
  attemptId: paymentIdentifierSchema,
  zpTransToken: z.string().nullish(),
}).passthrough().meta({ id: "PaymentZaloPayCreateData" });

const vnpayCreateDataSchema = z.object({
  paymentUrl: z.string().min(1),
  attemptId: paymentIdentifierSchema,
}).passthrough().meta({ id: "PaymentVnpayCreateData" });

const zalopayCallbackResponseSchema = z.object({
  return_code: z.number().int(),
  return_message: z.string(),
}).passthrough().meta({ id: "PaymentZaloPayCallbackResponse" });

const vnpayIpnResponseSchema = z.object({
  RspCode: z.string(),
  Message: z.string(),
}).passthrough().meta({ id: "PaymentVnpayIpnResponse" });

const vnpayReturnDataSchema = z.object({
  valid: z.boolean(),
  responseCode: z.string().nullable().optional(),
  transactionStatus: z.string().nullable().optional(),
  transactionReference: z.string().nullable().optional(),
  transactionNumber: z.string().nullable().optional(),
  amount: z.number().nullable().optional(),
}).passthrough().meta({ id: "PaymentVnpayReturnData" });

const reconciliationDataSchema = z.object({
  scanned: z.number().int().nonnegative(),
  expired: z.number().int().nonnegative(),
  reconciled: z.number().int().nonnegative(),
  providerErrors: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  runId: paymentIdentifierSchema,
}).passthrough().meta({ id: "PaymentReconciliationData" });

const reconciliationRunSchema = z.object({
  id: paymentIdentifierSchema,
  trigger: z.string(),
  status: z.string(),
}).passthrough();

const reconciliationRunsDataSchema = z.array(reconciliationRunSchema).meta({
  id: "PaymentReconciliationRunsData",
});

export {
  reconciliationDataSchema,
  reconciliationRunsDataSchema,
  reconciliationRunsQuerySchema,
  reconciliationSchema,
  vnpayCallbackQuerySchema,
  vnpayCreateDataSchema,
  vnpayCreateSchema,
  vnpayIpnResponseSchema,
  vnpayReturnDataSchema,
  zalopayCallbackBodySchema,
  zalopayCallbackResponseSchema,
  zalopayCreateDataSchema,
  zalopayCreateSchema,
};
