import express from "express";
import * as controller from "@/modules/product-manager/controller/product-manager.controller.js";
import * as validation from "@/modules/product-manager/validation/product-manager.validation.js";
import { authMiddleware, mediaUpload, requireRole, upload, validate } from "@/middleware/index.js";
import { PRODUCT_MANAGEMENT_ROLE_VALUES } from "@/shared/constants/roles.js";

const router = express.Router();
const canManageClientContent = [
  authMiddleware,
  requireRole(...PRODUCT_MANAGEMENT_ROLE_VALUES),
];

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

router.use(...canManageClientContent);

router.get("/categories", validate(validation.categoryQuerySchema, "query"), controller.listCategories);
router.get("/categories/slug/:slug", controller.getCategoryBySlug);
router.get("/categories/:id", controller.getCategory);
router.post("/categories", categoryUpload, validate(validation.categoryCreateSchema), controller.createCategory);
router.patch("/categories/:id", categoryUpload, validate(validation.categoryUpdateSchema), controller.updateCategory);
router.delete("/categories/:id", controller.deleteCategory);

router.get("/products", validate(validation.productQuerySchema, "query"), controller.listProducts);
router.get("/products/:id", controller.getProduct);
router.post("/products", validate(validation.productCreateSchema), controller.createProduct);
router.patch("/products/:id", validate(validation.productUpdateSchema), controller.updateProduct);
router.delete("/products/:id", controller.deleteProduct);

router.get("/products/:productId/images", controller.listProductImages);
router.post(
  "/products/:productId/images",
  upload.single("image"),
  validate(validation.imageCreateSchema),
  controller.createProductImage,
);
router.patch(
  "/product-images/:imageId",
  validate(validation.imageUpdateSchema),
  controller.updateProductImage,
);
router.delete("/product-images/:imageId", controller.deleteProductImage);
router.patch("/product-images/:imageId/set-primary", controller.setPrimaryProductImage);

router.get("/banners", validate(validation.bannerQuerySchema, "query"), controller.listBanners);
router.get("/banners/:id", controller.getBanner);
router.post("/banners", bannerUpload, validate(validation.bannerCreateSchema), controller.createBanner);
router.patch("/banners/:id", bannerUpload, validate(validation.bannerUpdateSchema), controller.updateBanner);
router.delete("/banners/:id", controller.deleteBanner);

router.get("/videos", validate(validation.videoQuerySchema, "query"), controller.listVideos);
router.get("/videos/:id", controller.getVideo);
router.post("/videos", videoUpload, validate(validation.videoCreateSchema), controller.createVideo);
router.patch("/videos/:id", videoUpload, validate(validation.videoUpdateSchema), controller.updateVideo);
router.delete("/videos/:id", controller.deleteVideo);

router.get("/page-sections", validate(validation.pageSectionQuerySchema, "query"), controller.listPageSections);
router.get("/page-sections/:key", controller.getPageSection);
router.patch("/page-sections/:key", validate(validation.pageSectionUpdateSchema), controller.updatePageSection);

export default router;
