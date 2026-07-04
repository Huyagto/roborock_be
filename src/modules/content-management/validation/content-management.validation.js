import { z } from "zod";

const displayStatusSchema = z.enum(["ACTIVE", "INACTIVE", "OUT_OF_STOCK"]);
const contentStatusSchema = z.enum(["ACTIVE", "INACTIVE"]);
const categoryStatusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);
const productStatusSchema = z.enum(["DRAFT", "PENDING_REVIEW", "ACTIVE", "TEMPORARILY_HIDDEN", "INACTIVE", "DISCONTINUED"]);

const ALLOWED_SECTION_KEYS = [
  "home.hero",
  "home.featured_products",
  "home.brand_video",
  "home.shop-the-look",
  "home.roborock-app",
  "introduce.hero",
  "introduce.story",
  "introduce.vision-mission",
  "introduce.core-values",
  "introduce.quote",
  "introduce.timeline",
  "introduce.awards",
  "introduce.award-logos",
  "introduce.contact",
  "products.banner",
];

function numberLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    return Number(value);
  }, schema);
}

function booleanLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    if (typeof value === "boolean") return value;
    return value === "true" || value === "1";
  }, schema);
}

function dateLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    return new Date(value);
  }, schema);
}

const paginationQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(100).default(12)),
  search: z.string().optional(),
  status: z.string().optional(),
});

const productQuerySchema = paginationQuerySchema.extend({
  categoryId: numberLike(z.number().int().positive().optional()),
  isFeatured: booleanLike(z.boolean().optional()),
  includeDeleted: booleanLike(z.boolean().optional()),
  sortBy: z.enum(["createdAt", "updatedAt", "name", "priceOnline", "sortOrder"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

function jsonLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }, schema);
}

const productCreateSchema = z.object({
  name: z.string().min(1).max(200),
  slug: z.string().min(1).max(220),
  sku: z.string().min(1).max(50).optional(),
  brand: z.string().max(100).optional().nullable(),
  badge: z.string().max(80).optional().nullable(),
  shortDescription: z.string().max(500).optional().nullable(),
  description: z.string().optional().nullable(),
  features: jsonLike(z.union([z.array(z.any()), z.record(z.string(), z.any())]).optional()),
  specifications: jsonLike(z.union([z.array(z.any()), z.record(z.string(), z.any())]).optional()),
  priceOnline: numberLike(z.number().nonnegative()),
  pricePos: numberLike(z.number().nonnegative().optional()),
  categoryId: numberLike(z.number().int().positive()),
  warrantyMonths: numberLike(z.number().int().nonnegative().optional()),
  metaTitle: z.string().max(200).optional().nullable(),
  metaDescription: z.string().max(300).optional().nullable(),
  status: productStatusSchema.default("ACTIVE"),
  displayStatus: displayStatusSchema.default("ACTIVE"),
  isFeatured: booleanLike(z.boolean().default(false)),
  sortOrder: numberLike(z.number().int().nonnegative().default(0)),
});

const productUpdateSchema = productCreateSchema.partial().strict();

const categoryQuerySchema = paginationQuerySchema.extend({
  status: categoryStatusSchema.optional(),
  parentId: numberLike(z.number().int().positive().optional()),
  sortBy: z.enum(["createdAt", "name", "sortOrder"]).default("sortOrder"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

const categoryCreateSchema = z.object({
  name: z.string().min(1).max(100),
  slug: z.string().min(1).max(120),
  description: z.string().optional().nullable(),
  imageUrl: z.string().max(500).optional().nullable(),
  heroImageUrl: z.string().max(500).optional().nullable(),
  heroAlt: z.string().max(255).optional().nullable(),
  sortOrder: numberLike(z.number().int().nonnegative().default(0)),
  status: categoryStatusSchema.default("PUBLISHED"),
  parentId: numberLike(z.number().int().positive().optional().nullable()),
});

const categoryUpdateSchema = categoryCreateSchema.partial().strict();

const imageCreateSchema = z.object({
  alt: z.string().max(255).optional().nullable(),
  sortOrder: numberLike(z.number().int().nonnegative().optional()),
  isPrimary: booleanLike(z.boolean().optional()),
});

const imageUpdateSchema = z.object({
  alt: z.string().max(255).optional().nullable(),
  sortOrder: numberLike(z.number().int().nonnegative().optional()),
  isPrimary: booleanLike(z.boolean().optional()),
}).strict();

const productVariantCreateSchema = z.object({
  name: z.string().max(120).optional().nullable(),
  sku: z.string().max(80).optional().nullable(),
  colorName: z.string().max(80).optional().nullable(),
  colorHex: z.string().max(20).optional().nullable(),
  thumbnail: z.string().max(500).optional().nullable(),
  priceOnline: numberLike(z.number().nonnegative().optional()),
  pricePos: numberLike(z.number().nonnegative().optional()),
  sortOrder: numberLike(z.number().int().nonnegative().default(0)),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

const productVariantUpdateSchema = productVariantCreateSchema.partial().strict();

const bannerQuerySchema = paginationQuerySchema.extend({
  pageKey: z.string().optional(),
  status: contentStatusSchema.optional(),
});

const bannerCreateSchema = z.object({
  pageKey: z.enum(["home", "product", "introduce", "promotion"]),
  title: z.string().max(240).optional().nullable(),
  subtitle: z.string().max(300).optional().nullable(),
  ctaText: z.string().max(120).optional().nullable(),
  ctaLink: z.string().max(500).optional().nullable(),
  alt: z.string().max(255).optional().nullable(),
  sortOrder: numberLike(z.number().int().nonnegative().default(0)),
  status: contentStatusSchema.default("ACTIVE"),
  startAt: dateLike(z.date().optional()),
  endAt: dateLike(z.date().optional()),
});

const bannerUpdateSchema = bannerCreateSchema.partial().strict();

const videoQuerySchema = paginationQuerySchema.extend({
  pageKey: z.string().optional(),
  sectionKey: z.string().optional(),
  status: contentStatusSchema.optional(),
});

const videoCreateSchema = z.object({
  pageKey: z.string().max(80).optional().nullable(),
  sectionKey: z.enum(["hero", "product-intro", "brand-story", "home.hero", "home.brand_video"]),
  title: z.string().max(240).optional().nullable(),
  description: z.string().optional().nullable(),
  videoUrl: z.string().max(500).optional(),
  posterUrl: z.string().max(500).optional().nullable(),
  autoplay: booleanLike(z.boolean().default(false)),
  muted: booleanLike(z.boolean().default(true)),
  loop: booleanLike(z.boolean().default(false)),
  sortOrder: numberLike(z.number().int().nonnegative().default(0)),
  status: contentStatusSchema.default("ACTIVE"),
});

const videoUpdateSchema = videoCreateSchema.partial().strict();

const pageSectionQuerySchema = z.object({
  page: z.string().optional(),
  status: contentStatusSchema.optional(),
});

const pageSectionUpdateSchema = z.object({
  eyebrow: z.string().max(120).optional().nullable(),
  title: z.string().max(240).optional().nullable(),
  subtitle: z.string().max(300).optional().nullable(),
  description: z.string().optional().nullable(),
  ctaLabel: z.string().max(120).optional().nullable(),
  ctaHref: z.string().max(500).optional().nullable(),
  imageUrl: z.string().max(500).optional().nullable(),
  videoUrl: z.string().max(500).optional().nullable(),
  posterUrl: z.string().max(500).optional().nullable(),
  sortOrder: numberLike(z.number().int().nonnegative().optional()),
  status: contentStatusSchema.optional(),
}).strict();

export {
  ALLOWED_SECTION_KEYS,
  productQuerySchema,
  productCreateSchema,
  productUpdateSchema,
  categoryQuerySchema,
  categoryCreateSchema,
  categoryUpdateSchema,
  imageCreateSchema,
  imageUpdateSchema,
  productVariantCreateSchema,
  productVariantUpdateSchema,
  bannerQuerySchema,
  bannerCreateSchema,
  bannerUpdateSchema,
  videoQuerySchema,
  videoCreateSchema,
  videoUpdateSchema,
  pageSectionQuerySchema,
  pageSectionUpdateSchema,
};
