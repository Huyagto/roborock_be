import * as checkoutService from "@/modules/orders/service/orders-storefront-checkout.service.js";
import * as queryService from "@/modules/orders/service/orders-storefront.service.js";
import success from "@/shared/responses/success.js";

async function createOrder(req, res, next) {
  try {
    return success(
      res,
      201,
      "Online order created successfully",
      await checkoutService.createOrder(req.user.id, req.validated),
    );
  } catch (error) {
    return next(error);
  }
}

async function listOrders(req, res, next) {
  try {
    return success(
      res,
      200,
      "Online orders retrieved successfully",
      await queryService.listOrders(req.user.id, req.validated),
    );
  } catch (error) {
    return next(error);
  }
}

async function listMine(req, res, next) {
  return listOrders(req, res, next);
}

async function getOrderById(req, res, next) {
  try {
    return success(
      res,
      200,
      "Online order retrieved successfully",
      await queryService.getOrderById(req.user.id, req.validated.id),
    );
  } catch (error) {
    return next(error);
  }
}

export {
  createOrder,
  getOrderById,
  listMine,
  listOrders,
};
