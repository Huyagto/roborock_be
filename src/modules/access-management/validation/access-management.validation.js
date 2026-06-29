import { z } from "zod";

const roleCreateSchema = z.object({
  name: z.string().min(2).max(50),
});

const roleUpdateSchema = roleCreateSchema.partial();

const rolePermissionsSchema = z.object({
  permissions: z.array(z.string().min(1)).default([]),
});

const rolesQuerySchema = z.object({
  includeCustomer: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((value) => value === true || value === "true"),
});

const usersQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: z.string().trim().optional(),
  roleName: z.string().trim().optional(),
  scope: z.enum(["backoffice", "all"]).default("backoffice"),
});

const userRoleSchema = z.object({
  roleId: z.coerce.number().int().positive(),
});

const userBranchesSchema = z.object({
  branchIds: z.array(z.coerce.number().int().positive()).default([]),
});

const auditLogQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  module: z.string().trim().optional(),
  action: z.string().trim().optional(),
  userId: z.coerce.number().int().positive().optional(),
});

export {
  auditLogQuerySchema,
  roleCreateSchema,
  rolePermissionsSchema,
  roleUpdateSchema,
  userBranchesSchema,
  rolesQuerySchema,
  userRoleSchema,
  usersQuerySchema,
};
