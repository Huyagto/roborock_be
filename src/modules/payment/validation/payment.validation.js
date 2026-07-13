import { z } from "zod";

const zalopayCreateSchema = z.object({
  orderId: z.union([z.string().trim().min(1).max(100), z.number().int().nonnegative()]),
  amount: z.coerce.number().int().positive(),
  description: z.string().trim().min(1).max(255).optional(),
});

const vnpayCreateSchema = zalopayCreateSchema;
const reconciliationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export { reconciliationSchema, vnpayCreateSchema, zalopayCreateSchema };
