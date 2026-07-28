import * as service from "@/modules/cart/service/cart.service.js";
import MESSAGES from "@/shared/constants/messages.js";
import success from "@/shared/responses/success.js";

async function getCart(req, res, next) {
  try {
    const result = await service.getCart(req.user.id);
    return success(res, 200, MESSAGES.CART.GET_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function addToCart(req, res, next) {
  try {
    const result = await service.addToCart(req.user.id, req.validated);
    return success(res, 200, MESSAGES.CART.ADD_ITEM_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function updateCartItem(req, res, next) {
  try {
    const result = await service.updateCartItem(req.user.id, req.validated);
    return success(res, 200, MESSAGES.CART.UPDATE_ITEM_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function removeFromCart(req, res, next) {
  try {
    const result = await service.removeFromCart(
      req.user.id,
      req.validated.productId,
    );
    return success(res, 200, MESSAGES.CART.REMOVE_ITEM_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function clearCart(req, res, next) {
  try {
    const result = await service.clearCart(req.user.id);
    return success(res, 200, MESSAGES.CART.CLEAR_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

export {
  getCart,
  addToCart,
  updateCartItem,
  removeFromCart,
  clearCart,
};
