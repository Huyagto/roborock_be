import express from "express";
import * as controller from "@/modules/access-management/controller/access-management.controller.js";
import * as validation from "@/modules/access-management/validation/access-management.validation.js";
import { authMiddleware, requirePermission, validate } from "@/middleware/index.js";

const router = express.Router();
const can = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

router.get("/roles", can("role.read"), controller.listRoles);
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

router.get("/users", can("user.read"), controller.listUsers);
router.patch("/users/:id/role", can("user.update"), validate(validation.userRoleSchema), controller.updateUserRole);

export default router;
