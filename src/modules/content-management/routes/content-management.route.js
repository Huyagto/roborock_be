import express from "express";
import * as controller from "@/modules/content-management/controller/content-management.controller.js";
import * as validation from "@/modules/content-management/validation/content-management.validation.js";
import { authMiddleware, createRateLimiter, mediaUpload, requirePermission, upload, validate, validateUploadSignatures } from "@/middleware/index.js";

const router = express.Router();
const can = (...permissions) => requirePermission(...permissions);
const uploadLimiter = createRateLimiter({ windowMs: 60_000, max: 30, code: "CONTENT_UPLOAD_RATE_LIMITED" });

const bannerUpload = upload.fields([
  { name: "desktopImage", maxCount: 1 },
  { name: "mobileImage", maxCount: 1 },
]);

const videoUpload = mediaUpload.fields([
  { name: "video", maxCount: 1 },
  { name: "poster", maxCount: 1 },
]);

const categoryUpload = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "heroImage", maxCount: 1 },
]);

router.use(authMiddleware);

router.get("/categories", can("category.read"), validate(validation.categoryQuerySchema, "query"), controller.listCategories);
router.get("/categories/slug/:slug", can("category.read"), controller.getCategoryBySlug);
router.get("/categories/:id", can("category.read"), controller.getCategory);
router.post("/categories", can("category.create"), uploadLimiter, categoryUpload, validateUploadSignatures, validate(validation.categoryCreateSchema), controller.createCategory);
router.patch("/categories/:id", can("category.update"), uploadLimiter, categoryUpload, validateUploadSignatures, validate(validation.categoryUpdateSchema), controller.updateCategory);
router.delete("/categories/:id", can("category.delete"), controller.deleteCategory);

router.get("/products", can("product.read"), validate(validation.productQuerySchema, "query"), controller.listProducts);
router.get("/products/:id", can("product.read"), controller.getProduct);
router.post("/products", can("product.create"), validate(validation.productCreateSchema), controller.createProduct);
router.patch("/products/:id", can("product.update"), validate(validation.productUpdateSchema), controller.updateProduct);
router.delete("/products/:id", can("product.delete"), controller.deleteProduct);
router.patch("/products/:id/restore", can("product.update"), controller.restoreProduct);

router.get("/products/:productId/images", can("product_image.read"), controller.listProductImages);
router.post(
  "/products/:productId/images",
  can("product_image.create"),
  uploadLimiter,
  upload.single("image"),
  validateUploadSignatures,
  validate(validation.imageCreateSchema),
  controller.createProductImage,
);
router.patch(
  "/product-images/:imageId",
  can("product_image.update"),
  validate(validation.imageUpdateSchema),
  controller.updateProductImage,
);
router.delete("/product-images/:imageId", can("product_image.delete"), controller.deleteProductImage);
router.patch("/product-images/:imageId/set-primary", can("product_image.update"), controller.setPrimaryProductImage);
router.get("/products/:productId/variants", can("product.read"), controller.listProductVariants);
router.post(
  "/products/:productId/variants",
  can("product.update"),
  uploadLimiter,
  upload.single("thumbnail"),
  validateUploadSignatures,
  validate(validation.productVariantCreateSchema),
  controller.createProductVariant,
);
router.patch(
  "/product-variants/:variantId",
  can("product.update"),
  uploadLimiter,
  upload.single("thumbnail"),
  validateUploadSignatures,
  validate(validation.productVariantUpdateSchema),
  controller.updateProductVariant,
);
router.delete("/product-variants/:variantId", can("product.update"), controller.deleteProductVariant);

router.get("/banners", can("banner.read"), validate(validation.bannerQuerySchema, "query"), controller.listBanners);
router.get("/banners/:id", can("banner.read"), controller.getBanner);
router.post("/banners", can("banner.create"), uploadLimiter, bannerUpload, validateUploadSignatures, validate(validation.bannerCreateSchema), controller.createBanner);
router.patch("/banners/:id", can("banner.update"), uploadLimiter, bannerUpload, validateUploadSignatures, validate(validation.bannerUpdateSchema), controller.updateBanner);
router.delete("/banners/:id", can("banner.delete"), controller.deleteBanner);

router.get("/videos", can("video.read"), validate(validation.videoQuerySchema, "query"), controller.listVideos);
router.get("/videos/:id", can("video.read"), controller.getVideo);
router.post("/videos", can("video.create"), uploadLimiter, videoUpload, validateUploadSignatures, validate(validation.videoCreateSchema), controller.createVideo);
router.patch("/videos/:id", can("video.update"), uploadLimiter, videoUpload, validateUploadSignatures, validate(validation.videoUpdateSchema), controller.updateVideo);
router.delete("/videos/:id", can("video.delete"), controller.deleteVideo);

router.get("/page-sections", can("page_section.read"), validate(validation.pageSectionQuerySchema, "query"), controller.listPageSections);
router.get("/page-sections/:key", can("page_section.read"), controller.getPageSection);
router.patch("/page-sections/:key", can("page_section.update"), validate(validation.pageSectionUpdateSchema), controller.updatePageSection);

export default router;
