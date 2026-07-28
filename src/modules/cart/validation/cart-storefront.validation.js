import { z } from "zod";
import { numberLike } from "@/shared/validation/coercion.js";

const positiveIntegerLike = () =>
  numberLike(z.number().int().positive());

const cartStorefrontAddItemBodySchema = z.object({
  productId: positiveIntegerLike(),
  quantity: numberLike(z.number().int().min(1)),
}).passthrough().meta({ id: "CartStorefrontAddItemBody" });

const cartStorefrontUpdateItemBodySchema = z.object({
  productId: positiveIntegerLike(),
  quantity: numberLike(z.number().int().min(0)),
}).passthrough().meta({ id: "CartStorefrontUpdateItemBody" });

const cartStorefrontProductIdParamsSchema = z.object({
  productId: positiveIntegerLike(),
}).passthrough().meta({ id: "CartStorefrontProductIdParams" });

const nullableStringSchema = z.string().nullable().optional();
const wireNumberSchema = z.union([z.number(), z.string()]);

const cartStorefrontProductSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  sku: z.string(),
  thumbnail: nullableStringSchema,
  priceOnline: wireNumberSchema,
  status: z.string(),
}).passthrough();

const cartStorefrontItemSchema = z.object({
  id: z.number().int().positive(),
  cartId: z.number().int().positive(),
  productId: z.number().int().positive(),
  quantity: z.number().int().positive(),
  product: cartStorefrontProductSchema,
}).passthrough();

const cartStorefrontDataSchema = z.object({
  id: z.number().int().positive(),
  customerId: z.number().int().positive(),
  createdAt: z.any(),
  updatedAt: z.any(),
  items: z.array(cartStorefrontItemSchema),
  totalAmount: z.number().nonnegative(),
}).passthrough().meta({ id: "CartStorefrontData" });

export {
  cartStorefrontAddItemBodySchema,
  cartStorefrontDataSchema,
  cartStorefrontProductIdParamsSchema,
  cartStorefrontUpdateItemBodySchema,
};
