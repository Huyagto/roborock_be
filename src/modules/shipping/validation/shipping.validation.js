import { z } from "zod";

const positiveInt = z.coerce.number().int().positive();

const ghnFeeSchema = z.object({
  branchId: positiveInt,
  toDistrictId: positiveInt.optional(),
  toWardCode: z.string().trim().min(1).optional(),
  provinceId: positiveInt.optional(),
  provinceName: z.string().trim().max(120).optional(),
  wardCode: z.string().trim().min(1).optional(),
  wardName: z.string().trim().max(120).optional(),
  serviceId: positiveInt.optional(),
  serviceTypeId: positiveInt.optional(),
  weight: positiveInt.optional(),
  length: positiveInt.optional(),
  width: positiveInt.optional(),
  height: positiveInt.optional(),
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
