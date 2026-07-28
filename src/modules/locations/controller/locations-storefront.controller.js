import * as service from "@/modules/locations/service/locations-storefront.service.js";
import success from "@/shared/responses/success.js";

function setPublicCacheHeaders(res, maxAgeSeconds = 30) {
  res.set(
    "Cache-Control",
    `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds * 2}`,
  );
}

async function listBranches(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(
      res,
      200,
      "Client branches retrieved successfully",
      await service.listBranches(req.validated),
    );
  } catch (error) {
    return next(error);
  }
}

export { listBranches };
