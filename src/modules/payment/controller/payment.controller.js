import success from "@/shared/responses/success.js";
import * as service from "@/modules/payment/service/payment.service.js";
import * as vnpayService from "@/modules/payment/service/vnpay.service.js";

async function createZaloPayOrder(req, res, next) {
  try {
    const paymentInput = await service.authorizeOrderPayment(req.user, req.validated);
    const result = await service.createZaloPayOrder(paymentInput);
    return success(res, 200, "ZaloPay payment created successfully", result);
  } catch (error) {
    return next(error);
  }
}

function handleZaloPayCallback(req, res) {
  try {
    service.verifyZaloPayCallback(req.body);
    return res.json({ return_code: 1, return_message: "success" });
  } catch (error) {
    return res.status(error.status || 500).json({
      return_code: -1,
      return_message: error.message || "callback verification failed",
    });
  }
}

function getClientIp(req) {
  return req.headers["x-forwarded-for"] || req.socket?.remoteAddress || req.ip;
}

async function createVnpayPayment(req, res, next) {
  try {
    const paymentInput = await service.authorizeOrderPayment(req.user, req.validated);
    const result = vnpayService.createVnpayPayment({
      ...paymentInput,
      ipAddress: getClientIp(req),
    });
    return success(res, 200, "VNPAY payment created successfully", result);
  } catch (error) {
    return next(error);
  }
}

function handleVnpayIpn(req, res) {
  try {
    const result = vnpayService.verifyVnpayCallback(req.query);
    if (!result.valid) return res.json({ RspCode: "97", Message: "Invalid Checksum" });

    console.log("VNPAY IPN verified:", req.query);
    return res.json({ RspCode: "00", Message: "Confirm Success" });
  } catch (error) {
    return res.json({ RspCode: "99", Message: error.message || "Unknown error" });
  }
}

function handleVnpayReturn(req, res, next) {
  try {
    return success(res, 200, "VNPAY return verified", vnpayService.verifyVnpayCallback(req.query));
  } catch (error) {
    return next(error);
  }
}

export {
  createVnpayPayment,
  createZaloPayOrder,
  handleVnpayIpn,
  handleVnpayReturn,
  handleZaloPayCallback,
};
