import { z } from "zod";

const knowledgeCategoryValues = [
  "PRODUCT_GUIDE",
  "PRODUCT_COMPARISON",
  "ORDER_GUIDE",
  "PAYMENT",
  "SHIPPING",
  "WARRANTY",
  "RETURN_POLICY",
  "TROUBLESHOOTING",
  "WEBSITE_HELP",
  "FAQ",
];

const contentStatusValues = ["DRAFT", "PUBLISHED", "ARCHIVED"];

const knowledgeArticleBodySchema = z.object({
  slug: z.string().trim().min(2).max(260),
  title: z.string().trim().min(2).max(240),
  summary: z.string().trim().max(1000).optional().or(z.literal("")).or(z.null()),
  content: z.string().trim().min(20),
  category: z.enum(knowledgeCategoryValues),
  status: z.enum(contentStatusValues).default("DRAFT"),
  tags: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  metadata: z.record(z.string(), z.any()).optional().or(z.null()),
  sourceUrl: z.string().trim().url().max(500).optional().or(z.literal("")).or(z.null()),
});

const knowledgeArticlePatchSchema = knowledgeArticleBodySchema.partial();

const knowledgeArticleParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const knowledgeArticleQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  category: z.enum(knowledgeCategoryValues).optional(),
  status: z.enum(contentStatusValues).optional(),
});

export {
  knowledgeArticleBodySchema,
  knowledgeArticleParamsSchema,
  knowledgeArticlePatchSchema,
  knowledgeArticleQuerySchema,
  knowledgeCategoryValues,
};
