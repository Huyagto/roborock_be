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

const userCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(100),
  password: z.string().trim().min(6).max(100),
  roleId: z.coerce.number().int().positive(),
  status: z.enum(["ACTIVE", "INACTIVE", "BANNED"]).default("ACTIVE"),
  branchIds: z.array(z.coerce.number().int().positive()).default([]),
});

const userUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().max(100).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "BANNED"]).optional(),
  password: z.string().trim().min(6).max(100).optional(),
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

const branchUpsertSchema = z.object({
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().min(5).max(255),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  district: z.string().trim().max(100).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  email: z.string().trim().email().max(100).optional().or(z.literal("")),
  openingHours: z.string().trim().max(120).optional().or(z.literal("")),
  zaloUrl: z.string().trim().max(500).optional().or(z.literal("")),
  mapEmbedUrl: z.string().trim().max(1000).optional().or(z.literal("")),
  storeType: z.enum(["FLAGSHIP", "AUTHORIZED", "SERVICE_CENTER"]).default("AUTHORIZED"),
  sortOrder: z.coerce.number().int().min(0).default(0),
  managerId: z.coerce.number().int().positive().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
});

const branchUpdateSchema = branchUpsertSchema.partial();

const loginLogQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  status: z.enum(["ACTIVE", "REVOKED", "EXPIRED"]).optional(),
  userId: z.coerce.number().int().positive().optional(),
});

const errorLogQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(200).default(50),
});

const backupRestoreSchema = z.object({
  fileName: z.string().trim().min(1),
});

export {
  auditLogQuerySchema,
  backupRestoreSchema,
  branchUpdateSchema,
  branchUpsertSchema,
  errorLogQuerySchema,
  loginLogQuerySchema,
  roleCreateSchema,
  rolePermissionsSchema,
  roleUpdateSchema,
  userCreateSchema,
  userBranchesSchema,
  rolesQuerySchema,
  userRoleSchema,
  userUpdateSchema,
  usersQuerySchema,
};
