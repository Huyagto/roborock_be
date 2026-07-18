import * as service from "@/modules/content-management/service/content-management.service.js";
import success from "@/shared/responses/success.js";

const ok = (res, message, data) => success(res, 200, message, data);
const created = (res, message, data) => success(res, 201, message, data);

function actorFrom(req) {
  return { userId: req.user?.id, roleCode: req.user?.role, ipAddress: req.ip };
}

async function listProducts(req, res, next) {
  try {
    return ok(res, "Products retrieved successfully", await service.listProducts(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getProduct(req, res, next) {
  try {
    return ok(res, "Product retrieved successfully", await service.getProduct(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function createProduct(req, res, next) {
  try {
    return created(res, "Product created successfully", await service.createProduct(req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateProduct(req, res, next) {
  try {
    return ok(res, "Product updated successfully", await service.updateProduct(req.params.id, req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function deleteProduct(req, res, next) {
  try {
    return ok(res, "Product deleted successfully", await service.deleteProduct(req.params.id, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function restoreProduct(req, res, next) {
  try {
    return ok(res, "Product restored successfully", await service.restoreProduct(req.params.id, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listCategories(req, res, next) {
  try {
    return ok(res, "Categories retrieved successfully", await service.listCategories(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getCategory(req, res, next) {
  try {
    return ok(res, "Category retrieved successfully", await service.getCategory(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function getCategoryBySlug(req, res, next) {
  try {
    return ok(res, "Category retrieved successfully", await service.getCategoryBySlug(req.params.slug));
  } catch (err) {
    next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    return created(res, "Category created successfully", await service.createCategory(req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    return ok(res, "Category updated successfully", await service.updateCategory(req.params.id, req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    return ok(res, "Category archived successfully", await service.deleteCategory(req.params.id, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listProductImages(req, res, next) {
  try {
    return ok(res, "Product images retrieved successfully", await service.listProductImages(req.params.productId));
  } catch (err) {
    next(err);
  }
}

async function createProductImage(req, res, next) {
  try {
    return created(
      res,
      "Product image created successfully",
      await service.createProductImage(req.params.productId, req.validated, req.file, actorFrom(req)),
    );
  } catch (err) {
    next(err);
  }
}

async function updateProductImage(req, res, next) {
  try {
    return ok(res, "Product image updated successfully", await service.updateProductImage(req.params.imageId, req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function deleteProductImage(req, res, next) {
  try {
    return ok(res, "Product image deleted successfully", await service.deleteProductImage(req.params.imageId, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function setPrimaryProductImage(req, res, next) {
  try {
    return ok(res, "Primary product image updated successfully", await service.setPrimaryProductImage(req.params.imageId, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listProductVariants(req, res, next) {
  try {
    return ok(res, "Product variants retrieved successfully", await service.listProductVariants(req.params.productId));
  } catch (err) {
    next(err);
  }
}

async function createProductVariant(req, res, next) {
  try {
    return created(
      res,
      "Product variant created successfully",
      await service.createProductVariant(req.params.productId, req.validated, actorFrom(req), req.file),
    );
  } catch (err) {
    next(err);
  }
}

async function updateProductVariant(req, res, next) {
  try {
    return ok(res, "Product variant updated successfully", await service.updateProductVariant(req.params.variantId, req.validated, actorFrom(req), req.file));
  } catch (err) {
    next(err);
  }
}

async function deleteProductVariant(req, res, next) {
  try {
    return ok(res, "Product variant deleted successfully", await service.deleteProductVariant(req.params.variantId, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listBanners(req, res, next) {
  try {
    return ok(res, "Banners retrieved successfully", await service.listBanners(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getBanner(req, res, next) {
  try {
    return ok(res, "Banner retrieved successfully", await service.getBanner(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function createBanner(req, res, next) {
  try {
    return created(res, "Banner created successfully", await service.createBanner(req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateBanner(req, res, next) {
  try {
    return ok(res, "Banner updated successfully", await service.updateBanner(req.params.id, req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function deleteBanner(req, res, next) {
  try {
    return ok(res, "Banner deleted successfully", await service.deleteBanner(req.params.id, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listVideos(req, res, next) {
  try {
    return ok(res, "Videos retrieved successfully", await service.listVideos(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getVideo(req, res, next) {
  try {
    return ok(res, "Video retrieved successfully", await service.getVideo(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function createVideo(req, res, next) {
  try {
    return created(res, "Video created successfully", await service.createVideo(req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateVideo(req, res, next) {
  try {
    return ok(res, "Video updated successfully", await service.updateVideo(req.params.id, req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function deleteVideo(req, res, next) {
  try {
    return ok(res, "Video deleted successfully", await service.deleteVideo(req.params.id, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listPageSections(req, res, next) {
  try {
    return ok(res, "Page sections retrieved successfully", await service.listPageSections(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getPageSection(req, res, next) {
  try {
    return ok(res, "Page section retrieved successfully", await service.getPageSection(req.params.key));
  } catch (err) {
    next(err);
  }
}

async function updatePageSection(req, res, next) {
  try {
    return ok(res, "Page section updated successfully", await service.updatePageSection(req.params.key, req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

export {
  listCategories,
  getCategory,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory,
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  restoreProduct,
  listProductImages,
  createProductImage,
  updateProductImage,
  deleteProductImage,
  setPrimaryProductImage,
  listProductVariants,
  createProductVariant,
  updateProductVariant,
  deleteProductVariant,
  listBanners,
  getBanner,
  createBanner,
  updateBanner,
  deleteBanner,
  listVideos,
  getVideo,
  createVideo,
  updateVideo,
  deleteVideo,
  listPageSections,
  getPageSection,
  updatePageSection,
};
