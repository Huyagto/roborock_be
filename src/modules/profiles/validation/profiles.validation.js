import { z } from "zod";

const createProfileSchema = z.object({
  phone: z.string().max(20).optional(),
  address: z.string().max(255).optional(),
  isDefault: z.boolean().optional(),
});

const updateProfileSchema = z.object({
  phone: z.string().max(20).optional(),
  address: z.string().max(255).optional(),
  isDefault: z.boolean().optional(),
});

export { createProfileSchema, updateProfileSchema };