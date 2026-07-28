import * as service from "@/modules/catalog/service/catalog-storefront.service.js";
import success from "@/shared/responses/success.js";

function setPublicCacheHeaders(res, maxAgeSeconds = 60) {
  res.set(
    "Cache-Control",
    `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds * 2}`,
  );
}

async function listProducts(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client products retrieved successfully",
      await service.listProducts(req.validated),
    );
  } catch (error) {
    return next(error);
  }
}

async function listCategories(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client categories retrieved successfully",
      await service.listCategories(req.validated),
    );
  } catch (error) {
    return next(error);
  }
}

async function getCategoryBySlug(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client category retrieved successfully",
      await service.getCategoryBySlug(req.params.slug),
    );
  } catch (error) {
    return next(error);
  }
}

async function getProductBySlug(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client product retrieved successfully",
      await service.getProductBySlug(req.params.slug),
    );
  } catch (error) {
    return next(error);
  }
}

export {
  getCategoryBySlug,
  getProductBySlug,
  listCategories,
  listProducts,
};
