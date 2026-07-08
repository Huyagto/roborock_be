import express from "express";
import * as controller from "@/modules/access-management/controller/access-management.controller.js";
import * as validation from "@/modules/access-management/validation/access-management.validation.js";
import { authMiddleware, requireAnyPermission, requirePermission, requireRole, validate } from "@/middleware/index.js";
import { ROLES } from "@/shared/constants/roles.js";

const router = express.Router();
const can = (...permissions) => requirePermission(...permissions);
const canAny = (...permissions) => requireAnyPermission(...permissions);

router.use(authMiddleware);

router.get("/roles", canAny("role.read", "user.update"), controller.listRoles);
router.get("/roles/:id", can("role.read"), controller.getRole);
router.post("/roles", can("role.update"), validate(validation.roleCreateSchema), controller.createRole);
router.patch("/roles/:id", can("role.update"), validate(validation.roleUpdateSchema), controller.updateRole);
router.put(
  "/roles/:id/permissions",
  can("permission.assign"),
  validate(validation.rolePermissionsSchema),
  controller.replaceRolePermissions,
);

router.get("/permissions", can("role.read"), controller.listPermissions);
router.get("/permissions/tree", can("role.read"), controller.listPermissionTree);

router.get("/branches", can("branch.read"), controller.listBranches);
router.post("/branches", can("branch.create"), validate(validation.branchUpsertSchema), controller.createBranch);
router.patch("/branches/:id", can("branch.update"), validate(validation.branchUpdateSchema), controller.updateBranch);

router.get("/users", can("user.read"), validate(validation.usersQuerySchema, "query"), controller.listUsers);
router.post("/users", requireRole(ROLES.SYSTEM_ADMIN), validate(validation.userCreateSchema), controller.createUser);
router.patch("/users/:id", requireRole(ROLES.SYSTEM_ADMIN), validate(validation.userUpdateSchema), controller.updateUserProfile);
router.patch("/users/:id/role", requireRole(ROLES.SYSTEM_ADMIN), validate(validation.userRoleSchema), controller.updateUserRole);
router.put("/users/:id/branches", requireRole(ROLES.SYSTEM_ADMIN), validate(validation.userBranchesSchema), controller.replaceUserBranches);
router.get("/audit-logs", can("audit_log.read"), validate(validation.auditLogQuerySchema, "query"), controller.listAuditLogs);
router.get("/activity-logs", can("audit_log.read"), validate(validation.auditLogQuerySchema, "query"), controller.listActivityLogs);
router.get("/staff-change-history", can("audit_log.read"), validate(validation.auditLogQuerySchema, "query"), controller.listStaffChangeHistory);
router.get("/login-logs", can("audit_log.read"), validate(validation.loginLogQuerySchema, "query"), controller.listLoginLogs);
router.get("/error-logs", can("audit_log.read"), validate(validation.errorLogQuerySchema, "query"), controller.listErrorLogs);
export default router;
