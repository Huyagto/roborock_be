import { z } from "zod";
import { booleanLike, numberLike } from "@/shared/validation/coercion.js";

const productQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(100).default(12)),
  search: z.string().optional(),
  categoryId: numberLike(z.number().int().positive().optional()),
  categorySlug: z.string().optional(),
  isFeatured: booleanLike(z.boolean().optional()),
  view: z.enum(["catalog", "full"]).default("catalog"),
  sortBy: z.enum(["createdAt", "updatedAt", "name", "priceOnline", "sortOrder"]).default("sortOrder"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

const categoryQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(100).default(50)),
  search: z.string().optional(),
  parentId: numberLike(z.number().int().positive().optional()),
}).meta({ id: "CatalogCategoryListQuery" });

const productListQuerySchema = productQuerySchema.meta({
  id: "CatalogProductListQuery",
});

const catalogSlugParamsSchema = z.object({
  slug: z.string().trim().min(1).max(220),
}).meta({ id: "CatalogSlugParams" });

const wireNumberSchema = z.union([z.number(), z.string()]);
const nullableStringSchema = z.string().nullable().optional();

const catalogCategorySummarySchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  slug: z.string(),
}).passthrough();

const catalogProductImageSchema = z.object({
  imageUrl: z.string(),
  alt: nullableStringSchema,
  role: z.string().optional(),
  isPrimary: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  width: z.number().int().nullable().optional(),
  height: z.number().int().nullable().optional(),
}).passthrough();

const catalogProductVariantSchema = z.object({
  id: z.number().int().positive().optional(),
  name: nullableStringSchema,
  colorName: nullableStringSchema,
  colorHex: nullableStringSchema,
  thumbnail: nullableStringSchema,
  sortOrder: z.number().int().optional(),
}).passthrough();

const catalogProductWireSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  slug: z.string(),
  priceOnline: wireNumberSchema,
  category: catalogCategorySummarySchema.nullable().optional(),
  images: z.array(catalogProductImageSchema).optional(),
  variants: z.array(catalogProductVariantSchema).optional(),
}).passthrough();

const catalogCategoryWireSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  slug: z.string(),
  imageUrl: nullableStringSchema,
  heroImageUrl: nullableStringSchema,
  heroAlt: nullableStringSchema,
}).passthrough();

const catalogPaginationSchema = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  totalPages: z.number().int().nonnegative(),
});

const catalogProductListDataSchema = z.object({
  items: z.array(catalogProductWireSchema),
  pagination: catalogPaginationSchema,
}).passthrough().meta({ id: "CatalogProductListData" });

const catalogProductDetailDataSchema = catalogProductWireSchema.meta({
  id: "CatalogProductDetailData",
});

const catalogCategoryListDataSchema = z.object({
  items: z.array(catalogCategoryWireSchema),
  pagination: catalogPaginationSchema,
}).passthrough().meta({ id: "CatalogCategoryListData" });

const catalogCategoryDetailDataSchema = catalogCategoryWireSchema.meta({
  id: "CatalogCategoryDetailData",
});

export {
  catalogCategoryDetailDataSchema,
  catalogCategoryListDataSchema,
  catalogProductDetailDataSchema,
  catalogProductListDataSchema,
  catalogSlugParamsSchema,
  categoryQuerySchema,
  productListQuerySchema,
  productQuerySchema,
};
