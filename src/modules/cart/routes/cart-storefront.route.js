import express from "express";
import { authMiddleware, requirePermission, validate } from "@/middleware/index.js";
import * as controller from "@/modules/cart/controller/cart.controller.js";
import { cartStorefrontOperations } from "@/modules/cart/contract/cart-storefront.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();

registerOperationRoute(
  router,
  cartStorefrontOperations.get,
  authMiddleware,
  requirePermission("cart.read"),
  controller.getCart,
);

registerOperationRoute(
  router,
  cartStorefrontOperations.items.add,
  authMiddleware,
  requirePermission("cart.update"),
  validate(cartStorefrontOperations.items.add.request.body, "body"),
  controller.addToCart,
);

registerOperationRoute(
  router,
  cartStorefrontOperations.items.update,
  authMiddleware,
  requirePermission("cart.update"),
  validate(cartStorefrontOperations.items.update.request.body, "body"),
  controller.updateCartItem,
);

registerOperationRoute(
  router,
  cartStorefrontOperations.items.remove,
  authMiddleware,
  requirePermission("cart.update"),
  validate(cartStorefrontOperations.items.remove.request.params, "params"),
  controller.removeFromCart,
);

registerOperationRoute(
  router,
  cartStorefrontOperations.clear,
  authMiddleware,
  requirePermission("cart.update"),
  controller.clearCart,
);

export default router;
