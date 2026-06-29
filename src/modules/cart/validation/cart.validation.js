import { z } from "zod";

export const addToCartSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(1),
});

export const updateCartItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(0),
});