import express from "express";
import * as controller from "@/modules/cart/controller/cart.controller.js";
import * as validation from "@/modules/cart/validation/cart.validation.js";
import { authMiddleware, requirePermission, validate } from "@/middleware/index.js";

const router = express.Router();

router.get(
  "/",
  authMiddleware,
  requirePermission("cart.read"),
  controller.getCart
);

router.post(
  "/items",
  authMiddleware,
  requirePermission("cart.update"),
  validate(validation.addToCartSchema),
  controller.addToCart
);

router.patch(
  "/items",
  authMiddleware,
  requirePermission("cart.update"),
  validate(validation.updateCartItemSchema),
  controller.updateCartItem
);

router.delete(
  "/items/:productId",
  authMiddleware,
  requirePermission("cart.update"),
  controller.removeFromCart
);

router.delete(
  "/",
  authMiddleware,
  requirePermission("cart.update"),
  controller.clearCart
);

export default router;
