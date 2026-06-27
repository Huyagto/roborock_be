import express from "express";
import * as controller from "@/modules/products/controller/products.controller.js";
import * as validation from "@/modules/products/validation/products.validation.js";
import { authMiddleware, requireRole, upload, validate } from "@/middleware/index.js";
import { PRODUCT_MANAGEMENT_ROLE_VALUES } from "@/shared/constants/roles.js";

const router = express.Router();
const canManageProducts = [authMiddleware, requireRole(...PRODUCT_MANAGEMENT_ROLE_VALUES)];
const productUpload = upload.fields([
  { name: "thumbnail", maxCount: 1 },
  { name: "images", maxCount: 20 },
]);

router.get(
  "/",
  validate(validation.queryProductSchema, "query"),
  controller.getAll,
);

router.get(
  "/featured",
  validate(validation.featuredQuerySchema, "query"),
  controller.getFeatured,
);

router.get("/slug/:slug", controller.getBySlug);

router.post(
  "/",
  ...canManageProducts,
  productUpload,
  validate(validation.createProductSchema),
  controller.create,
);

router.put(
  "/:id",
  ...canManageProducts,
  productUpload,
  validate(validation.updateProductSchema),
  controller.update,
);

router.delete(
  "/:id",
  ...canManageProducts,
  controller.remove,
);

router.post(
  "/:id/images",
  ...canManageProducts,
  upload.array("images", 20),
  validate(validation.createImagesSchema),
  controller.addImages,
);

router.patch(
  "/:id/images/reorder",
  ...canManageProducts,
  validate(validation.reorderImagesSchema),
  controller.reorderImages,
);

router.delete(
  "/:id/images/:imageId",
  ...canManageProducts,
  controller.deleteImage,
);

router.post(
  "/:id/variants",
  ...canManageProducts,
  validate(validation.variantInputSchema),
  controller.createVariant,
);

router.put(
  "/:id/variants/:variantId",
  ...canManageProducts,
  validate(validation.variantInputSchema.partial()),
  controller.updateVariant,
);

router.delete(
  "/:id/variants/:variantId",
  ...canManageProducts,
  controller.deleteVariant,
);

router.get("/:id", controller.getById);

export default router;
