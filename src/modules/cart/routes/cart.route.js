import express from "express";
import * as controller from "@/modules/cart/controller/cart.controller.js";
import * as validation from "@/modules/cart/validation/cart.validation.js";
import { authMiddleware, requireRole, validate } from "@/middleware/index.js";
import { ROLES } from "@/shared/constants/roles.js";

const router = express.Router();

router.get(
  "/",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  controller.getCart
);

router.post(
  "/items",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  validate(validation.addToCartSchema),
  controller.addToCart
);

router.patch(
  "/items",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  validate(validation.updateCartItemSchema),
  controller.updateCartItem
);

router.delete(
  "/items/:productId",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  controller.removeFromCart
);

router.delete(
  "/",
  authMiddleware,
  requireRole(ROLES.CUSTOMER),
  controller.clearCart
);

export default router;