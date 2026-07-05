import success from "@/shared/responses/success.js";
import * as shippingService from "../service/shipping.service.js";
import * as ghnService from "../service/ghn.service.js";

async function listGhnProvinces(req, res, next) {
  try {
    return success(
      res,
      200,
      "GHN provinces retrieved successfully",
      await ghnService.listProvinces(),
    );
  } catch (error) {
    return next(error);
  }
}
async function listGhnDistricts(req, res, next) {
  try {
    return success(
      res,
      200,
      "GHN districts retrieved successfully",
      await ghnService.listDistricts(req.validated.provinceId),
    );
  } catch (error) {
    return next(error);
  }
}
async function listGhnWards(req, res, next) {
  try {
    return success(
      res,
      200,
      "GHN wards retrieved successfully",
      await ghnService.listWards(req.validated.districtId),
    );
  } catch (error) {
    return next(error);
  }
}

async function calculateGhnFee(req, res, next) {
  try {
    return success(
      res,
      200,
      "Tính phí GHN thành công",
      await shippingService.calculateFee(req.validated),
    );
  } catch (error) {
    return next(error);
  }
}
async function createShippingOrder(req, res, next) {
  try {
    return success(
      res,
      201,
      "Tạo vận đơn thành công",
      await shippingService.createShippingOrder(
        req.params.orderId,
        req.user.id,
      ),
    );
  } catch (error) {
    return next(error);
  }
}
async function mockWebhook(req, res, next) {
  try {
    return success(
      res,
      200,
      "Cập nhật trạng thái vận chuyển thành công",
      await shippingService.handleMockWebhook(req.validated, req.user.id),
    );
  } catch (error) {
    return next(error);
  }
}

async function listMockOrders(req, res, next) {
  try {
    return success(
      res,
      200,
      "Mock shipping orders retrieved successfully",
      await shippingService.listMockShippingOrders(),
    );
  } catch (error) {
    return next(error);
  }
}

async function completeMockOrder(req, res, next) {
  try {
    return success(
      res,
      200,
      "Hoàn thành giao hàng thành công",
      await shippingService.completeMockShippingOrder(req.params.id, req.user.id),
    );
  } catch (error) {
    return next(error);
  }
}

export {
  calculateGhnFee,
  createShippingOrder,
  listGhnDistricts,
  listGhnProvinces,
  listGhnWards,
  listMockOrders,
  completeMockOrder,
  mockWebhook,
};
