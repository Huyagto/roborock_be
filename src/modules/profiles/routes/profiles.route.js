import express from "express";
import * as controller from "@/modules/profiles/controller/profiles.controller.js";
import * as validation from "@/modules/profiles/validation/profiles.validation.js";
import { authMiddleware, requireRole, validate } from "@/middleware/index.js";
import { ROLES } from "@/shared/constants/roles.js";

const router = express.Router();

router.get(
  "/",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  controller.getAll
);

router.get(
  "/:id",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  controller.getById
);

router.post(
  "/",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  validate(validation.createProfileSchema),
  controller.create
);

router.put(
  "/:id",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  validate(validation.updateProfileSchema),
  controller.update
);

router.delete(
  "/:id",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  controller.remove
);

router.patch(
  "/:id/set-default",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  controller.setDefault
);

export default router;