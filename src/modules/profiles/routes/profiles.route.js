import express from "express";
import * as controller from "@/modules/profiles/controller/profiles.controller.js";
import * as validation from "@/modules/profiles/validation/profiles.validation.js";
import { authMiddleware, requirePermission, validate } from "@/middleware/index.js";

const router = express.Router();

router.get(
  "/",
  authMiddleware,
  requirePermission("profile.read"),
  controller.getAll
);

router.get(
  "/:id",
  authMiddleware,
  requirePermission("profile.read"),
  controller.getById
);

router.post(
  "/",
  authMiddleware,
  requirePermission("profile.update"),
  validate(validation.createProfileSchema),
  controller.create
);

router.put(
  "/:id",
  authMiddleware,
  requirePermission("profile.update"),
  validate(validation.updateProfileSchema),
  controller.update
);

router.delete(
  "/:id",
  authMiddleware,
  requirePermission("profile.update"),
  controller.remove
);

router.patch(
  "/:id/set-default",
  authMiddleware,
  requirePermission("profile.update"),
  controller.setDefault
);

export default router;
