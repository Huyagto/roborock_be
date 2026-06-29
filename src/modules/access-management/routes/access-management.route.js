import express from "express";
import * as controller from "@/modules/access-management/controller/access-management.controller.js";
import * as validation from "@/modules/access-management/validation/access-management.validation.js";
import { authMiddleware, requireAnyPermission, requirePermission, validate } from "@/middleware/index.js";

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

router.get("/users", can("user.read"), validate(validation.usersQuerySchema, "query"), controller.listUsers);
router.patch("/users/:id/role", can("user.update"), validate(validation.userRoleSchema), controller.updateUserRole);
router.put("/users/:id/branches", can("user.update"), validate(validation.userBranchesSchema), controller.replaceUserBranches);
router.get("/audit-logs", can("audit_log.read"), validate(validation.auditLogQuerySchema, "query"), controller.listAuditLogs);

export default router;
