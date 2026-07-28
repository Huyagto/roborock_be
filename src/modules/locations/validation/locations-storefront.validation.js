import { z } from "zod";
import { numberLike } from "@/shared/validation/coercion.js";

const locationsCartItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
}).passthrough();

const locationsStorefrontBranchesListQuerySchema = z.object({
  items: z.union([
    z.string(),
    z.array(locationsCartItemSchema),
  ]).optional(),
  address: z.string().trim().max(500).optional(),
  latitude: numberLike(z.number().min(-90).max(90).optional()),
  longitude: numberLike(z.number().min(-180).max(180).optional()),
  provinceId: numberLike(z.number().int().positive().optional()),
  provinceName: z.string().trim().max(120).optional(),
  districtId: numberLike(z.number().int().positive().optional()),
  districtName: z.string().trim().max(120).optional(),
  wardCode: z.string().trim().max(20).optional(),
  wardName: z.string().trim().max(120).optional(),
}).passthrough().meta({
  id: "LocationsStorefrontBranchesListQuery",
});

const nullableStringSchema = z.string().nullable().optional();
const nullableNumberSchema = z.number().nullable().optional();

const locationsBranchImageSchema = z.object({
  imageUrl: z.string(),
  alt: nullableStringSchema,
  sortOrder: z.number().int().optional(),
}).passthrough();

const locationsBranchWireSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  address: z.string(),
  city: nullableStringSchema,
  district: nullableStringSchema,
  phone: nullableStringSchema,
  email: nullableStringSchema,
  openingHours: nullableStringSchema,
  mapEmbedUrl: nullableStringSchema,
  latitude: nullableNumberSchema,
  longitude: nullableNumberSchema,
  storeType: z.string(),
  status: z.string(),
  sortOrder: z.number().int(),
  images: z.array(locationsBranchImageSchema),
  imageUrl: nullableStringSchema,
  heroImageUrl: nullableStringSchema,
  thumbnailUrl: nullableStringSchema,
  imageAlt: z.string(),
  stockStatus: z
    .enum(["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"])
    .nullable(),
  availableQuantity: z.number().nonnegative(),
  requestedQuantity: z.number().nonnegative(),
  distanceKm: nullableNumberSchema,
  distance: nullableStringSchema,
  locationMatchScore: z.number().int().nonnegative(),
  stockRank: z.number().int().nonnegative(),
  isRecommended: z.boolean(),
  estimatedShippingFee: z.number().nonnegative(),
}).passthrough();

const locationsStorefrontBranchesListDataSchema = z
  .array(locationsBranchWireSchema)
  .meta({ id: "LocationsStorefrontBranchesListData" });

export {
  locationsStorefrontBranchesListDataSchema,
  locationsStorefrontBranchesListQuerySchema,
};
