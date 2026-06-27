import * as service from "@/modules/products/service/products.service.js";
import MESSAGES from "@/shared/constants/messages.js";
import success from "@/shared/responses/success.js";

async function getAll(req, res, next) {
  try {
    const result = await service.getProducts(req.validated);
    return success(res, 200, MESSAGES.PRODUCT.GET_ALL_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function getFeatured(req, res, next) {
  try {
    const result = await service.getFeaturedProducts(req.validated);
    return success(res, 200, MESSAGES.PRODUCT.GET_ALL_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const result = await service.getProductById(req.params.id);
    return success(res, 200, MESSAGES.PRODUCT.GET_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function getBySlug(req, res, next) {
  try {
    const result = await service.getProductBySlug(req.params.slug);
    return success(res, 200, MESSAGES.PRODUCT.GET_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const result = await service.createProduct(req.validated, req.files);
    return success(res, 201, MESSAGES.PRODUCT.CREATE_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const result = await service.updateProduct(req.params.id, req.validated, req.files);
    return success(res, 200, MESSAGES.PRODUCT.UPDATE_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await service.deleteProduct(req.params.id);
    return success(res, 200, MESSAGES.PRODUCT.DELETE_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function addImages(req, res, next) {
  try {
    const result = await service.addProductImages(
      req.params.id,
      req.validated.images,
      req.files || [],
    );
    return success(res, 201, MESSAGES.PRODUCT.ADD_IMAGE_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function reorderImages(req, res, next) {
  try {
    const result = await service.reorderProductImages(req.params.id, req.validated.images);
    return success(res, 200, MESSAGES.PRODUCT.REORDER_IMAGE_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function deleteImage(req, res, next) {
  try {
    await service.deleteProductImage(req.params.id, req.params.imageId);
    return success(res, 200, MESSAGES.PRODUCT.DELETE_IMAGE_SUCCESS);
  } catch (err) {
    next(err);
  }
}

async function createVariant(req, res, next) {
  try {
    const result = await service.createProductVariant(req.params.id, req.validated);
    return success(res, 201, MESSAGES.PRODUCT.CREATE_VARIANT_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function updateVariant(req, res, next) {
  try {
    const result = await service.updateProductVariant(req.params.id, req.params.variantId, req.validated);
    return success(res, 200, MESSAGES.PRODUCT.UPDATE_VARIANT_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function deleteVariant(req, res, next) {
  try {
    await service.deleteProductVariant(req.params.id, req.params.variantId);
    return success(res, 200, MESSAGES.PRODUCT.DELETE_VARIANT_SUCCESS);
  } catch (err) {
    next(err);
  }
}

export {
  getAll,
  getFeatured,
  getById,
  getBySlug,
  create,
  update,
  remove,
  addImages,
  reorderImages,
  deleteImage,
  createVariant,
  updateVariant,
  deleteVariant,
};
