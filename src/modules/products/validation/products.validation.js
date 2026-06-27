import { z } from "zod";

const productStatusSchema = z.enum([
  "DRAFT",
  "PENDING_REVIEW",
  "ACTIVE",
  "TEMPORARILY_HIDDEN",
  "INACTIVE",
  "DISCONTINUED",
]);
const imageRoleSchema = z.enum(["THUMBNAIL", "GALLERY", "HERO", "DETAIL"]);
const variantStatusSchema = z.enum(["ACTIVE", "INACTIVE"]);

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

function jsonLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    if (typeof value !== "string") return value;
    return JSON.parse(value);
  }, schema);
}

const imageInputSchema = z.object({
  imageUrl: z.string().min(1),
  alt: z.string().optional().nullable(),
  role: imageRoleSchema.optional(),
  width: numberLike(z.number().int().positive().optional()),
  height: numberLike(z.number().int().positive().optional()),
  mimeType: z.string().optional().nullable(),
  sizeBytes: numberLike(z.number().int().nonnegative().optional()),
  sortOrder: numberLike(z.number().int().nonnegative().optional()),
});

const variantInputSchema = z.object({
  name: z.string().optional().nullable(),
  sku: z.string().optional().nullable(),
  colorName: z.string().optional().nullable(),
  colorHex: z.string().max(20).optional().nullable(),
  thumbnail: z.string().optional().nullable(),
  priceOnline: numberLike(z.number().nonnegative().optional()),
  pricePos: numberLike(z.number().nonnegative().optional()),
  sortOrder: numberLike(z.number().int().nonnegative().optional()),
  status: variantStatusSchema.optional(),
});

const createProductSchema = z.object({
  categoryId: numberLike(z.number().int().positive()),
  name: z.string().min(1).max(200),
  slug: z.string().min(1).max(220),
  sku: z.string().min(1).max(50),
  brand: z.string().max(100).optional().nullable(),
  badge: z.string().max(80).optional().nullable(),
  shortDescription: z.string().max(500).optional().nullable(),
  description: z.string().optional().nullable(),
  features: jsonLike(z.any().optional()),
  specifications: jsonLike(z.any().optional()),
  priceOnline: numberLike(z.number().nonnegative()),
  pricePos: numberLike(z.number().nonnegative()),
  weight: numberLike(z.number().nonnegative().optional()),
  warrantyMonths: numberLike(z.number().int().nonnegative().optional()),
  thumbnail: z.string().max(500).optional().nullable(),
  metaTitle: z.string().max(200).optional().nullable(),
  metaDescription: z.string().max(300).optional().nullable(),
  isFeatured: booleanLike(z.boolean().optional()),
  sortOrder: numberLike(z.number().int().nonnegative().optional()),
  status: productStatusSchema.optional(),
  images: jsonLike(z.array(imageInputSchema).optional()),
  variants: jsonLike(z.array(variantInputSchema).optional()),
});

const updateProductSchema = createProductSchema.partial();

const queryProductSchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(100).default(12)),
  search: z.string().optional(),
  categoryId: numberLike(z.number().int().positive().optional()),
  categorySlug: z.string().optional(),
  status: productStatusSchema.optional(),
  includeDeleted: booleanLike(z.boolean().optional()),
  sortBy: z.enum(["createdAt", "updatedAt", "name", "priceOnline", "sortOrder"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});

const featuredQuerySchema = z.object({
  limit: numberLike(z.number().int().positive().max(24).default(8)),
});

const createImagesSchema = z.object({
  images: jsonLike(z.array(imageInputSchema).default([])),
});

const reorderImagesSchema = z.object({
  images: z.array(
    z.object({
      id: numberLike(z.number().int().positive()),
      sortOrder: numberLike(z.number().int().nonnegative()),
    }),
  ).min(1),
});

export {
  createProductSchema,
  updateProductSchema,
  queryProductSchema,
  featuredQuerySchema,
  createImagesSchema,
  reorderImagesSchema,
  variantInputSchema,
};
