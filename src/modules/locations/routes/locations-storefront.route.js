import express from "express";
import { validate } from "@/middleware/index.js";
import { locationsStorefrontOperations } from "@/modules/locations/contract/locations-storefront.contract.js";
import * as controller from "@/modules/locations/controller/locations-storefront.controller.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();

registerOperationRoute(
  router,
  locationsStorefrontOperations.branches.list,
  validate(
    locationsStorefrontOperations.branches.list.request.query,
    "query",
  ),
  controller.listBranches,
);

export default router;
