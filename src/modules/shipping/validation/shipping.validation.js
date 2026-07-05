import { z } from "zod";

const positiveInt = z.coerce.number().int().positive();

const ghnFeeSchema = z.object({
  branchId: positiveInt,
  toDistrictId: positiveInt,
  toWardCode: z.string().trim().min(1),
  serviceId: positiveInt,
  weight: positiveInt,
  length: positiveInt,
  width: positiveInt,
  height: positiveInt,
  insuranceValue: z.coerce.number().nonnegative(),
});

const mockWebhookSchema = z.object({
  shippingOrderCode: z.string().trim().min(1),
  status: z.string().trim().transform((value) => value.toUpperCase()).pipe(
    z.literal("DELIVERED"),
  ),
});

const provinceQuerySchema = z.object({ provinceId: positiveInt });
const districtQuerySchema = z.object({ districtId: positiveInt });

export { districtQuerySchema, ghnFeeSchema, mockWebhookSchema, provinceQuerySchema };
