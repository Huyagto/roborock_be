import { z } from "zod";

const contentBannerListQuerySchema = z.object({
  page: z.string().optional(),
}).meta({ id: "ContentStorefrontBannerListQuery" });

const contentVideoListQuerySchema = z.object({
  pageKey: z.string().optional(),
  sectionKey: z.string().optional(),
}).meta({ id: "ContentStorefrontVideoListQuery" });

const contentPageSectionListQuerySchema = z.object({
  page: z.string().optional(),
  pageKey: z.string().optional(),
}).meta({ id: "ContentStorefrontPageSectionListQuery" });

const contentPageSectionKeyParamsSchema = z.object({
  key: z.string(),
}).meta({ id: "ContentStorefrontPageSectionKeyParams" });

const nullableStringSchema = z.string().nullable().optional();

const contentBannerSchema = z.object({
  id: z.number().int().positive(),
  pageKey: z.string(),
  title: nullableStringSchema,
  subtitle: nullableStringSchema,
  ctaText: nullableStringSchema,
  ctaLink: nullableStringSchema,
  desktopImageUrl: nullableStringSchema,
  mobileImageUrl: nullableStringSchema,
  alt: nullableStringSchema,
  sortOrder: z.number().int(),
  status: z.string(),
}).passthrough();

const contentVideoSchema = z.object({
  id: z.number().int().positive(),
  pageKey: nullableStringSchema,
  sectionKey: z.string(),
  title: nullableStringSchema,
  description: nullableStringSchema,
  videoUrl: z.string(),
  posterUrl: nullableStringSchema,
  autoplay: z.boolean(),
  muted: z.boolean(),
  loop: z.boolean(),
  sortOrder: z.number().int(),
  status: z.string(),
}).passthrough();

const contentSectionItemSchema = z.object({
  id: z.number().int().positive(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
}).passthrough();

const contentSectionMediaSchema = z.object({
  id: z.number().int().positive(),
  role: z.string(),
  mediaType: z.string(),
  url: z.string(),
  posterUrl: nullableStringSchema,
  sortOrder: z.number().int(),
}).passthrough();

const contentPageSectionSchema = z.object({
  id: z.number().int().positive(),
  key: z.string(),
  pageKey: z.string(),
  sectionKey: z.string(),
  eyebrow: nullableStringSchema,
  title: nullableStringSchema,
  subtitle: nullableStringSchema,
  description: nullableStringSchema,
  ctaLabel: nullableStringSchema,
  ctaHref: nullableStringSchema,
  imageUrl: nullableStringSchema,
  videoUrl: nullableStringSchema,
  posterUrl: nullableStringSchema,
  sortOrder: z.number().int(),
  items: z.array(contentSectionItemSchema),
  media: z.array(contentSectionMediaSchema),
}).passthrough();

const contentBannerListDataSchema = z.array(contentBannerSchema).meta({
  id: "ContentStorefrontBannerListData",
});

const contentVideoListDataSchema = z.array(contentVideoSchema).meta({
  id: "ContentStorefrontVideoListData",
});

const contentPageSectionListDataSchema = z.array(contentPageSectionSchema).meta({
  id: "ContentStorefrontPageSectionListData",
});

const contentPageSectionDetailDataSchema = contentPageSectionSchema.meta({
  id: "ContentStorefrontPageSectionDetailData",
});

export {
  contentBannerListDataSchema,
  contentBannerListQuerySchema,
  contentPageSectionDetailDataSchema,
  contentPageSectionKeyParamsSchema,
  contentPageSectionListDataSchema,
  contentPageSectionListQuerySchema,
  contentVideoListDataSchema,
  contentVideoListQuerySchema,
};
