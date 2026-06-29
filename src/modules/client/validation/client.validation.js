import { z } from "zod";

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

const productQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(100).default(12)),
  search: z.string().optional(),
  categoryId: numberLike(z.number().int().positive().optional()),
  isFeatured: booleanLike(z.boolean().optional()),
  sortBy: z.enum(["createdAt", "updatedAt", "name", "priceOnline", "sortOrder"]).default("sortOrder"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

const categoryQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(100).default(50)),
  search: z.string().optional(),
  parentId: numberLike(z.number().int().positive().optional()),
});

const bannerQuerySchema = z.object({
  page: z.string().optional(),
});

const videoQuerySchema = z.object({
  pageKey: z.string().optional(),
  sectionKey: z.string().optional(),
});

const pageSectionQuerySchema = z.object({
  page: z.string().optional(),
  pageKey: z.string().optional(),
});

export {
  productQuerySchema,
  categoryQuerySchema,
  bannerQuerySchema,
  videoQuerySchema,
  pageSectionQuerySchema,
};
