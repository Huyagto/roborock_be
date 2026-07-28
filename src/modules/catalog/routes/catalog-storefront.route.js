import express from "express";
import * as controller from "@/modules/catalog/controller/catalog-storefront.controller.js";
import { catalogStorefrontOperations } from "@/modules/catalog/contract/catalog-storefront.contract.js";
import { validate } from "@/middleware/index.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();

registerOperationRoute(
  router,
  catalogStorefrontOperations.categories.list,
  validate(
    catalogStorefrontOperations.categories.list.request.query,
    "query",
  ),
  controller.listCategories,
);
registerOperationRoute(
  router,
  catalogStorefrontOperations.categories.getBySlug,
  validate(
    catalogStorefrontOperations.categories.getBySlug.request.params,
    "params",
  ),
  controller.getCategoryBySlug,
);
registerOperationRoute(
  router,
  catalogStorefrontOperations.products.list,
  validate(
    catalogStorefrontOperations.products.list.request.query,
    "query",
  ),
  controller.listProducts,
);
registerOperationRoute(
  router,
  catalogStorefrontOperations.products.getBySlug,
  validate(
    catalogStorefrontOperations.products.getBySlug.request.params,
    "params",
  ),
  controller.getProductBySlug,
);

export default router;
