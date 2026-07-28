import express from "express";
import { validate } from "@/middleware/index.js";
import * as controller from "@/modules/content/controller/content-storefront.controller.js";
import { contentStorefrontOperations } from "@/modules/content/contract/content-storefront.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();

registerOperationRoute(
  router,
  contentStorefrontOperations.banners.list,
  validate(contentStorefrontOperations.banners.list.request.query, "query"),
  controller.listBanners,
);

registerOperationRoute(
  router,
  contentStorefrontOperations.videos.list,
  validate(contentStorefrontOperations.videos.list.request.query, "query"),
  controller.listVideos,
);

registerOperationRoute(
  router,
  contentStorefrontOperations.pageSections.list,
  validate(
    contentStorefrontOperations.pageSections.list.request.query,
    "query",
  ),
  controller.listPageSections,
);

registerOperationRoute(
  router,
  contentStorefrontOperations.pageSections.getByKey,
  validate(
    contentStorefrontOperations.pageSections.getByKey.request.params,
    "params",
  ),
  controller.getPageSection,
);

export default router;
