import * as service from "@/modules/content/service/content-storefront.service.js";
import success from "@/shared/responses/success.js";

function setPublicCacheHeaders(res, maxAgeSeconds = 60) {
  res.set(
    "Cache-Control",
    `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds * 2}`,
  );
}

async function listBanners(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client banners retrieved successfully",
      await service.listBanners(req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listVideos(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client videos retrieved successfully",
      await service.listVideos(req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listPageSections(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client page sections retrieved successfully",
      await service.listPageSections(req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function getPageSection(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client page section retrieved successfully",
      await service.getPageSection(req.validated.key),
    );
  } catch (error) {
    next(error);
  }
}

export {
  getPageSection,
  listBanners,
  listPageSections,
  listVideos,
};
