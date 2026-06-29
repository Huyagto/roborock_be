import { z } from "zod";

const roleCreateSchema = z.object({
  name: z.string().min(2).max(50),
});

const roleUpdateSchema = roleCreateSchema.partial();

const rolePermissionsSchema = z.object({
  permissions: z.array(z.string().min(1)).default([]),
});

const userRoleSchema = z.object({
  roleId: z.coerce.number().int().positive(),
});

export {
  roleCreateSchema,
  rolePermissionsSchema,
  roleUpdateSchema,
  userRoleSchema,
};
