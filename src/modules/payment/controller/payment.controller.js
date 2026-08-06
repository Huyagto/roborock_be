import success from "@/shared/responses/success.js";
import * as service from "@/modules/payment/service/payment.service.js";
import * as vnpayService from "@/modules/payment/service/vnpay.service.js";

function getClientIp(req) {
  return req.headers["x-forwarded-for"] || req.socket?.remoteAddress || req.ip;
}

function getVnpayEventKey(result) {
  return String(
    result.transactionNumber
      || (String(result.transactionReference) + ":" + result.responseCode),
  );
}

async function createCheckoutZaloPay(req, res, next) {
  let attempt;
  try {
    const paymentInput = await service.authorizeCheckoutPayment(
      req.user,
      req.validated.checkout,
      "ZALOPAY",
      req.validated.description,
    );
    const started = await service.beginCheckoutPaymentAttempt({
      ...paymentInput,
      provider: "ZALOPAY",
      idempotencyKey: req.get("Idempotency-Key"),
    });
    attempt = started.attempt;
    if (started.reused && attempt.checkoutUrl) {
      return success(res, 200, "ZaloPay checkout payment reused", {
        orderUrl: attempt.checkoutUrl,
        appTransId: attempt.providerReference,
        attemptId: attempt.id,
      });
    }

    const result = await service.createZaloPayOrder({
      orderId: "CHECKOUT-" + attempt.id,
      amount: paymentInput.amount,
      description: paymentInput.description,
    });
    await service.markPaymentAttemptPending(attempt.id, {
      providerReference: result.appTransId,
      checkoutUrl: result.orderUrl,
      providerPayload: { zpTransToken: result.zpTransToken || null },
    });
    return success(res, 200, "ZaloPay checkout payment created", {
      ...result,
      attemptId: attempt.id,
    });
  } catch (error) {
    if (attempt && !attempt.checkoutUrl) {
      await service
        .markPaymentAttemptCreationFailed(attempt.id, error)
        .catch(() => undefined);
    }
    return next(error);
  }
}

async function createCheckoutVnpay(req, res, next) {
  let attempt;
  try {
    const paymentInput = await service.authorizeCheckoutPayment(
      req.user,
      req.validated.checkout,
      "VNPAY",
      req.validated.description,
    );
    const started = await service.beginCheckoutPaymentAttempt({
      ...paymentInput,
      provider: "VNPAY",
      idempotencyKey: req.get("Idempotency-Key"),
    });
    attempt = started.attempt;
    if (started.reused && attempt.checkoutUrl) {
      return success(res, 200, "VNPAY checkout payment reused", {
        paymentUrl: attempt.checkoutUrl,
        attemptId: attempt.id,
      });
    }

    const providerReference = "CHECKOUT-" + attempt.id;
    const result = vnpayService.createVnpayPayment({
      orderId: providerReference,
      amount: paymentInput.amount,
      description: paymentInput.description,
      ipAddress: getClientIp(req),
    });
    await service.markPaymentAttemptPending(attempt.id, {
      providerReference,
      checkoutUrl: result.paymentUrl,
      providerPayload: Object.fromEntries(
        new URL(result.paymentUrl).searchParams.entries(),
      ),
    });
    return success(res, 200, "VNPAY checkout payment created", {
      ...result,
      attemptId: attempt.id,
    });
  } catch (error) {
    if (attempt && !attempt.checkoutUrl) {
      await service
        .markPaymentAttemptCreationFailed(attempt.id, error)
        .catch(() => undefined);
    }
    return next(error);
  }
}

async function getCheckoutPaymentAttempt(req, res, next) {
  try {
    return success(
      res,
      200,
      "Checkout payment attempt retrieved",
      await service.getCheckoutPaymentAttempt(req.user, req.validated.id),
    );
  } catch (error) {
    return next(error);
  }
}

async function createZaloPayOrder(req, res, next) {
  let attempt;
  try {
    const paymentInput = await service.authorizeOrderPayment(
      req.user,
      req.validated,
    );
    const started = await service.beginPaymentAttempt({
      provider: "ZALOPAY",
      orderReferenceId: paymentInput.orderReferenceId,
      amount: paymentInput.amount,
      purpose: paymentInput.purpose,
      description: paymentInput.description,
      idempotencyKey: req.get("Idempotency-Key"),
    });
    attempt = started.attempt;
    if (started.reused && attempt.checkoutUrl) {
      return success(res, 200, "ZaloPay payment reused", {
        orderUrl: attempt.checkoutUrl,
        appTransId: attempt.providerReference,
        attemptId: attempt.id,
      });
    }
    const result = await service.createZaloPayOrder({
      ...paymentInput,
      orderId: String(paymentInput.orderId) + "-" + attempt.id,
    });
    await service.markPaymentAttemptPending(attempt.id, {
      providerReference: result.appTransId,
      checkoutUrl: result.orderUrl,
      providerPayload: { zpTransToken: result.zpTransToken || null },
    });
    return success(res, 200, "ZaloPay payment created successfully", {
      ...result,
      attemptId: attempt.id,
    });
  } catch (error) {
    if (attempt && !attempt.checkoutUrl) {
      await service
        .markPaymentAttemptCreationFailed(attempt.id, error)
        .catch(() => undefined);
    }
    return next(error);
  }
}

async function handleZaloPayCallback(req, res) {
  try {
    const data = service.verifyZaloPayCallback(req.body);
    await service.processVerifiedCallback({
      provider: "ZALOPAY",
      eventKey: String(data.zp_trans_id || data.app_trans_id),
      providerReference: data.app_trans_id,
      providerTransaction: data.zp_trans_id,
      amount: data.amount,
      succeeded: true,
      payload: data,
    });
    return res.json({ return_code: 1, return_message: "success" });
  } catch (error) {
    return res.status(error.status || 500).json({
      return_code: -1,
      return_message: error.message || "callback verification failed",
    });
  }
}

async function createVnpayPayment(req, res, next) {
  let attempt;
  try {
    const paymentInput = await service.authorizeOrderPayment(
      req.user,
      req.validated,
    );
    const started = await service.beginPaymentAttempt({
      provider: "VNPAY",
      orderReferenceId: paymentInput.orderReferenceId,
      amount: paymentInput.amount,
      purpose: paymentInput.purpose,
      description: paymentInput.description,
      idempotencyKey: req.get("Idempotency-Key"),
    });
    attempt = started.attempt;
    if (started.reused && attempt.checkoutUrl) {
      return success(res, 200, "VNPAY payment reused", {
        paymentUrl: attempt.checkoutUrl,
        attemptId: attempt.id,
      });
    }
    const providerReference =
      String(paymentInput.orderId) + "-" + attempt.id;
    const result = vnpayService.createVnpayPayment({
      ...paymentInput,
      orderId: providerReference,
      ipAddress: getClientIp(req),
    });
    await service.markPaymentAttemptPending(attempt.id, {
      providerReference,
      checkoutUrl: result.paymentUrl,
      providerPayload: Object.fromEntries(
        new URL(result.paymentUrl).searchParams.entries(),
      ),
    });
    return success(res, 200, "VNPAY payment created successfully", {
      ...result,
      attemptId: attempt.id,
    });
  } catch (error) {
    if (attempt && !attempt.checkoutUrl) {
      await service
        .markPaymentAttemptCreationFailed(attempt.id, error)
        .catch(() => undefined);
    }
    return next(error);
  }
}

async function handleVnpayIpn(req, res) {
  try {
    const result = vnpayService.verifyVnpayCallback(req.query);
    if (!result.valid) {
      return res.json({ RspCode: "97", Message: "Invalid Checksum" });
    }
    await service.processVerifiedCallback({
      provider: "VNPAY",
      eventKey: getVnpayEventKey(result),
      providerReference: result.transactionReference,
      providerTransaction: result.transactionNumber,
      amount: result.amount,
      succeeded:
        result.responseCode === "00"
        && result.transactionStatus === "00",
      payload: req.query,
    });
    return res.json({ RspCode: "00", Message: "Confirm Success" });
  } catch (error) {
    return res.json({
      RspCode: "99",
      Message: error.message || "Unknown error",
    });
  }
}

async function handleVnpayReturn(req, res, next) {
  try {
    const result = vnpayService.verifyVnpayCallback(req.query);
    if (!result.valid) {
      return success(res, 200, "VNPAY return verified", result);
    }

    const processed = await service.processVerifiedCallback({
      provider: "VNPAY",
      eventKey: getVnpayEventKey(result),
      providerReference: result.transactionReference,
      providerTransaction: result.transactionNumber,
      amount: result.amount,
      succeeded:
        result.responseCode === "00"
        && result.transactionStatus === "00",
      payload: req.query,
    });
    return success(res, 200, "VNPAY return processed", {
      ...result,
      attemptId: processed.attempt?.id || null,
      attemptStatus: processed.attempt?.status || null,
      orderId: processed.orderId || processed.attempt?.orderId || null,
    });
  } catch (error) {
    return next(error);
  }
}

async function reconcilePayments(req, res, next) {
  try {
    return success(
      res,
      200,
      "Payment reconciliation completed",
      await service.reconcilePendingAttempts(req.validated || {}),
    );
  } catch (error) {
    return next(error);
  }
}

async function listReconciliationRuns(req, res, next) {
  try {
    return success(
      res,
      200,
      "Payment reconciliation runs retrieved",
      await service.listReconciliationRuns(req.query),
    );
  } catch (error) {
    return next(error);
  }
}

export {
  createCheckoutVnpay,
  createCheckoutZaloPay,
  createVnpayPayment,
  createZaloPayOrder,
  getCheckoutPaymentAttempt,
  handleVnpayIpn,
  handleVnpayReturn,
  handleZaloPayCallback,
  reconcilePayments,
  listReconciliationRuns,
};