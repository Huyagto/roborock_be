import express from "express";
import { authMiddleware, validate } from "@/middleware/index.js";
import * as controller from "@/modules/orders/controller/orders-storefront.controller.js";
import { ordersStorefrontOperations } from "@/modules/orders/contract/orders-storefront.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();

registerOperationRoute(
  router,
  ordersStorefrontOperations.create,
  authMiddleware,
  validate(ordersStorefrontOperations.create.request.body),
  controller.createOrder,
);
registerOperationRoute(
  router,
  ordersStorefrontOperations.list,
  authMiddleware,
  validate(ordersStorefrontOperations.list.request.query, "query"),
  controller.listOrders,
);
registerOperationRoute(
  router,
  ordersStorefrontOperations.listMine,
  authMiddleware,
  validate(ordersStorefrontOperations.listMine.request.query, "query"),
  controller.listMine,
);
registerOperationRoute(
  router,
  ordersStorefrontOperations.getById,
  authMiddleware,
  validate(ordersStorefrontOperations.getById.request.params, "params"),
  controller.getOrderById,
);

export default router;
