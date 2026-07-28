import { z } from "zod";
import { numberLike } from "@/shared/validation/coercion.js";

const supportTicketCreateBodySchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  orderId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  type: z
    .enum([
      "GENERAL",
      "ORDER_SUPPORT",
      "PRODUCT_FAULT",
      "WARRANTY",
      "FEEDBACK",
    ])
    .default("GENERAL"),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(3).max(2000),
}).meta({ id: "SupportStorefrontTicketCreateBody" });

const supportAssistantAnalyzeBodySchema = z.object({
  message: z.string().trim().min(5).max(2000),
}).meta({ id: "SupportStorefrontAssistantAnalyzeBody" });

const supportAssistantTicketCreateBodySchema = z.object({
  message: z.string().trim().min(5).max(2000),
}).meta({ id: "SupportStorefrontAssistantTicketCreateBody" });

const supportTicketListQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(
    z.number().int().positive().max(50).default(10),
  ),
  tab: z.enum(["support", "warranty"]).optional(),
  status: z.string().trim().max(60).optional(),
  search: z.string().trim().max(200).optional(),
}).meta({ id: "SupportStorefrontTicketListQuery" });

const supportTicketIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).meta({ id: "SupportStorefrontTicketIdParams" });

const supportTicketReferenceParamsSchema = z.object({
  reference: z.string().trim().min(1).max(100),
}).meta({ id: "SupportStorefrontTicketReferenceParams" });

const nullableStringSchema = z.string().nullable().optional();

const supportBranchSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
}).passthrough();

const supportProductSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  sku: z.string(),
  thumbnail: nullableStringSchema,
}).passthrough();

const supportCreatedTicketSchema = z.object({
  id: z.number().int().positive(),
  type: z.string(),
  status: z.string(),
  subject: z.string(),
  message: z.string(),
  createdAt: z.any(),
  updatedAt: z.any(),
  branch: supportBranchSchema.nullable().optional(),
  product: supportProductSchema.nullable().optional(),
  source: z.string().optional(),
  metadata: z.any().optional(),
}).passthrough();

const supportTicketWireSchema = z.object({
  id: z.number().int().positive(),
  reference: z.string(),
  recordSource: z.enum([
    "CUSTOMER_TICKET",
    "AFTER_SALES_CASE",
  ]),
  subject: z.string(),
  message: z.string(),
  status: z.string(),
  createdAt: z.any(),
  branch: supportBranchSchema.nullable().optional(),
  product: supportProductSchema.nullable().optional(),
}).passthrough();

const supportAttachmentSchema = z.object({
  id: z.number().int().positive(),
  fileName: nullableStringSchema,
  mediaType: z.string(),
  mimeType: nullableStringSchema,
  sizeBytes: z.number().int().nonnegative().nullable().optional(),
  cloudinaryUrl: nullableStringSchema,
  publicPath: z.string(),
  createdAt: z.any(),
}).passthrough();

const supportAssistantVerificationSchema = z.object({
  matchedOrder: z.any().nullable().optional(),
  matchedProduct: z.any().nullable().optional(),
  aiSuggestedDepartment: nullableStringSchema,
}).passthrough();

const supportAssistantAnalysisSchema = z.object({
  intent: z.string(),
  confidence: z.number(),
  customerSummary: z.string(),
}).passthrough();

const supportStorefrontTicketCreateDataSchema =
  supportCreatedTicketSchema.meta({
    id: "SupportStorefrontTicketCreateData",
  });

const supportStorefrontTicketListDataSchema = z.object({
  items: z.array(supportTicketWireSchema),
  pagination: z.object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().positive(),
  }).passthrough(),
  counts: z.object({
    support: z.number().int().nonnegative(),
    warranty: z.number().int().nonnegative(),
  }).passthrough(),
}).passthrough().meta({
  id: "SupportStorefrontTicketListData",
});

const supportStorefrontTicketDetailDataSchema =
  supportTicketWireSchema.extend({
    timeline: z.array(z.any()),
    attachments: z.array(supportAttachmentSchema).optional(),
  }).passthrough().meta({
    id: "SupportStorefrontTicketDetailData",
  });

const supportStorefrontAttachmentListDataSchema = z
  .array(supportAttachmentSchema)
  .meta({ id: "SupportStorefrontAttachmentListData" });

const supportStorefrontAssistantAnalyzeDataSchema = z.object({
  reply: z.string(),
  intent: z.string(),
  confidence: z.number(),
  customerSummary: z.string(),
  verification: supportAssistantVerificationSchema,
  suggestedTicket: z.any(),
}).passthrough().meta({
  id: "SupportStorefrontAssistantAnalyzeData",
});

const supportStorefrontAssistantTicketCreateDataSchema = z.object({
  reply: z.string(),
  createdTicket: supportCreatedTicketSchema.nullable(),
  suggestedTicket: z.any().nullable(),
  analysis: supportAssistantAnalysisSchema,
  verification: supportAssistantVerificationSchema,
}).passthrough().meta({
  id: "SupportStorefrontAssistantTicketCreateData",
});

export {
  supportAssistantAnalyzeBodySchema,
  supportAssistantTicketCreateBodySchema,
  supportStorefrontAssistantAnalyzeDataSchema,
  supportStorefrontAssistantTicketCreateDataSchema,
  supportStorefrontAttachmentListDataSchema,
  supportStorefrontTicketCreateDataSchema,
  supportStorefrontTicketDetailDataSchema,
  supportStorefrontTicketListDataSchema,
  supportTicketCreateBodySchema,
  supportTicketIdParamsSchema,
  supportTicketListQuerySchema,
  supportTicketReferenceParamsSchema,
};
