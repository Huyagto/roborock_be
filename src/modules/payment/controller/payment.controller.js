import success from "@/shared/responses/success.js";
import * as service from "@/modules/payment/service/payment.service.js";

async function createZaloPayOrder(req, res, next) {
  try {
    const result = await service.createZaloPayOrder(req.validated);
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

export { createZaloPayOrder, handleZaloPayCallback };
