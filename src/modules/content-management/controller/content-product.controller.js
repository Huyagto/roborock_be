import * as service from "@/modules/content-management/service/content-management.service.js";
import { actorFrom, created, ok } from "./content-controller.helpers.js";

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

export {
  createProduct,
  createProductImage,
  createProductVariant,
  deleteProduct,
  deleteProductImage,
  deleteProductVariant,
  getProduct,
  listProductImages,
  listProducts,
  listProductVariants,
  restoreProduct,
  setPrimaryProductImage,
  updateProduct,
  updateProductImage,
  updateProductVariant,
};
