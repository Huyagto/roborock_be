import env from "@/config/env.js";
import prisma from "@/config/prisma.js";
import { BACKOFFICE_ROLE_VALUES, ROLES } from "@/shared/constants/roles.js";
import {
  createHmacSha256,
  formatTransactionDate,
  sanitizeOrderId,
  safelyCompareMac,
} from "@/modules/payment/utils/zalopay.util.js";
import { queryVnpayPayment } from "./vnpay.service.js";
import { formatVnpayDate } from "../utils/vnpay.util.js";

const DEFAULT_DESCRIPTION = "Thanh toan don hang Roborock";
const PAYABLE_ORDER_STATUSES = new Set([
  "PENDING_CONFIRMATION",
]);
const TERMINAL_ATTEMPT_STATUSES = new Set(["SUCCEEDED", "FAILED", "EXPIRED", "CANCELLED"]);

function requireConfig(config) {
  const missing = Object.entries(config)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length) {
    throw {
      status: 500,
      code: "ZALOPAY_CONFIG_MISSING",
      message: `Missing ZaloPay configuration: ${missing.join(", ")}`,
    };
  }
}

function isBackofficeRole(roleName) {
  return BACKOFFICE_ROLE_VALUES.includes(roleName);
}

function normalizeRequestedOrderId(orderId) {
  if (typeof orderId === "number") {
    return {
      numericId: Number.isInteger(orderId) ? orderId : null,
      orderCode: Number.isInteger(orderId) ? String(orderId) : null,
    };
  }

  const raw = String(orderId || "").trim();
  if (!raw) {
    return { numericId: null, orderCode: null };
  }

  if (/^\d+$/.test(raw)) {
    return { numericId: Number(raw), orderCode: raw };
  }

  return { numericId: null, orderCode: raw };
}

function assertRequestedAmount(order, requestedAmount) {
  const normalizedRequestedAmount = Math.round(Number(requestedAmount));
  const expectedAmount = Math.round(Number(order.totalAmount || 0));

  if (!Number.isFinite(normalizedRequestedAmount) || normalizedRequestedAmount <= 0) {
    throw {
      status: 400,
      code: "INVALID_PAYMENT_AMOUNT",
      message: "Payment amount must be a positive number",
    };
  }

  if (normalizedRequestedAmount !== expectedAmount) {
    throw {
      status: 400,
      code: "PAYMENT_AMOUNT_MISMATCH",
      message: "Payment amount does not match order total",
      details: {
        expectedAmount,
        requestedAmount: normalizedRequestedAmount,
      },
    };
  }

  return normalizedRequestedAmount;
}

async function authorizeOrderPayment(user, { orderId, amount, description }) {
  if (!user?.id || !user?.role) {
    throw { status: 401, code: "UNAUTHORIZED", message: "Unauthorized" };
  }

  const { numericId, orderCode } = normalizeRequestedOrderId(orderId);
  if (!numericId && !orderCode) {
    throw {
      status: 400,
      code: "ORDER_REFERENCE_REQUIRED",
      message: "orderId is required",
    };
  }

  const order = await prisma.order.findFirst({
    where: {
      OR: [
        ...(numericId ? [{ id: numericId }] : []),
        ...(orderCode ? [{ code: orderCode }] : []),
      ],
    },
    select: {
      id: true,
      code: true,
      customerId: true,
      totalAmount: true,
      status: true,
      payments: { select: { status: true } },
    },
  });

  if (!order) {
    throw { status: 404, code: "ORDER_NOT_FOUND", message: "Order not found" };
  }

  if (!PAYABLE_ORDER_STATUSES.has(String(order.status))) {
    throw {
      status: 400,
      code: "ORDER_NOT_PAYABLE",
      message: "Order is not payable in its current status",
      details: { status: order.status },
    };
  }

  if (order.payments.some((payment) => ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status))) {
    throw {
      status: 409,
      code: "ORDER_ALREADY_PAID",
      message: "Order already has a successful payment",
    };
  }

  if (user.role === ROLES.CUSTOMER && Number(order.customerId) !== Number(user.id)) {
    throw {
      status: 403,
      code: "PERMISSION_DENIED",
      message: "You can only create payments for your own orders",
    };
  }

  if (user.role !== ROLES.CUSTOMER && !isBackofficeRole(user.role)) {
    throw {
      status: 403,
      code: "PERMISSION_DENIED",
      message: "Your role is not allowed to create order payments",
    };
  }

  return {
    orderId: order.code,
    orderReferenceId: order.id,
    amount: assertRequestedAmount(order, amount),
    description,
  };
}

function normalizeIdempotencyKey(value, provider, orderReferenceId) {
  const supplied = String(value || "").trim();
  if (supplied) return supplied.slice(0, 120);
  return `${provider}:${orderReferenceId}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}

async function beginPaymentAttempt({ provider, orderReferenceId, amount, description, idempotencyKey }) {
  const key = normalizeIdempotencyKey(idempotencyKey, provider, orderReferenceId);
  const existing = await prisma.paymentAttempt.findUnique({ where: { idempotencyKey: key } });
  if (existing) {
    if (Number(existing.orderId) !== Number(orderReferenceId) || Number(existing.amount) !== Number(amount) || existing.provider !== provider) {
      throw { status: 409, code: "IDEMPOTENCY_KEY_CONFLICT", message: "Idempotency key was already used for another payment" };
    }
    return { attempt: existing, reused: true };
  }

  try {
    return await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: Number(orderReferenceId) },
      select: { status: true, payments: { select: { status: true } } },
    });
    if (!order || !PAYABLE_ORDER_STATUSES.has(String(order.status))) {
      throw { status: 409, code: "ORDER_NOT_PAYABLE", message: "Order is no longer payable" };
    }
    if (order.payments.some((payment) => ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status))) {
      throw { status: 409, code: "ORDER_ALREADY_PAID", message: "Order already has a successful payment" };
    }
    await tx.payment.updateMany({
      where: { orderId: Number(orderReferenceId), method: "COD", status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    const payment = await tx.payment.create({
      data: {
        orderId: Number(orderReferenceId),
        method: provider,
        amount: Number(amount),
        status: "PROCESSING",
      },
    });
    const attempt = await tx.paymentAttempt.create({
      data: {
        orderId: Number(orderReferenceId),
        paymentId: payment.id,
        provider,
        amount: Number(amount),
        status: "CREATED",
        idempotencyKey: key,
        description: description || DEFAULT_DESCRIPTION,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    await tx.order.update({
      where: { id: Number(orderReferenceId) },
      data: { paymentMethod: provider },
    });
    return { attempt, reused: false };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error?.code === "P2002") {
      const raced = await prisma.paymentAttempt.findUnique({ where: { idempotencyKey: key } });
      if (raced && Number(raced.orderId) === Number(orderReferenceId) && Number(raced.amount) === Number(amount) && raced.provider === provider) {
        return { attempt: raced, reused: true };
      }
    }
    throw error;
  }
}

async function markPaymentAttemptPending(attemptId, { providerReference, checkoutUrl, providerPayload }) {
  return prisma.paymentAttempt.update({
    where: { id: Number(attemptId) },
    data: {
      status: "PENDING",
      providerReference,
      checkoutUrl,
      providerPayload,
    },
  });
}

async function markPaymentAttemptCreationFailed(attemptId, error) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.paymentAttempt.update({
      where: { id: Number(attemptId) },
      data: {
        status: "FAILED",
        failureCode: error?.code || "PROVIDER_CREATE_FAILED",
        failureMessage: String(error?.message || "Provider payment creation failed").slice(0, 500),
        completedAt: new Date(),
      },
    });
    if (attempt.paymentId) {
      await tx.payment.update({ where: { id: attempt.paymentId }, data: { status: "FAILED" } });
    }
    return attempt;
  });
}

async function processVerifiedCallback({ provider, eventKey, providerReference, providerTransaction, amount, succeeded, payload }) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.paymentAttempt.findFirst({
      where: { provider, providerReference: String(providerReference || "") },
      include: { payment: true, order: true },
    });
    if (!attempt) {
      throw { status: 404, code: "PAYMENT_ATTEMPT_NOT_FOUND", message: "Payment attempt not found for provider callback" };
    }
    if (Math.round(Number(attempt.amount)) !== Math.round(Number(amount))) {
      throw { status: 400, code: "PAYMENT_CALLBACK_AMOUNT_MISMATCH", message: "Callback amount does not match payment attempt" };
    }

    const existingEvent = await tx.paymentCallbackEvent.findUnique({
      where: { uq_payment_callback_provider_event: { provider, eventKey: String(eventKey) } },
    });
    if (existingEvent?.processed) {
      return { attempt, duplicate: true };
    }
    const event = existingEvent || await tx.paymentCallbackEvent.create({
      data: { attemptId: attempt.id, provider, eventKey: String(eventKey), payload, valid: true },
    });

    if (TERMINAL_ATTEMPT_STATUSES.has(attempt.status)) {
      await tx.paymentCallbackEvent.update({
        where: { id: event.id },
        data: { processed: true, processedAt: new Date(), result: `ALREADY_${attempt.status}` },
      });
      return { attempt, duplicate: true };
    }

    const nextAttemptStatus = succeeded ? "SUCCEEDED" : "FAILED";
    const nextPaymentStatus = succeeded ? "SUCCEEDED" : "FAILED";
    const completedAt = new Date();
    const updatedAttempt = await tx.paymentAttempt.update({
      where: { id: attempt.id },
      data: {
        status: nextAttemptStatus,
        providerTransaction: providerTransaction ? String(providerTransaction) : undefined,
        providerPayload: payload,
        completedAt,
        failureCode: succeeded ? null : "PROVIDER_REJECTED",
      },
    });
    if (attempt.paymentId) {
      await tx.payment.update({
        where: { id: attempt.paymentId },
        data: {
          status: nextPaymentStatus,
          transactionCode: providerTransaction ? String(providerTransaction).slice(0, 100) : String(providerReference).slice(0, 100),
          paidAt: succeeded ? completedAt : null,
        },
      });
    }
    await tx.paymentCallbackEvent.update({
      where: { id: event.id },
      data: { processed: true, processedAt: completedAt, result: nextAttemptStatus },
    });
    return { attempt: updatedAttempt, duplicate: false };
  });
}

async function reconcilePendingAttemptsCore({ limit = 50 } = {}) {
  const attempts = await prisma.paymentAttempt.findMany({
    where: { status: { in: ["CREATED", "PENDING"] } },
    orderBy: { updatedAt: "asc" },
    take: Math.min(200, Math.max(1, Number(limit) || 50)),
  });
  const now = new Date();
  let expired = 0;
  let reconciled = 0;
  let providerErrors = 0;
  for (const attempt of attempts) {
    if (attempt.expiresAt && attempt.expiresAt <= now) {
      await prisma.$transaction([
        prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: "EXPIRED", completedAt: now, lastReconciledAt: now, failureCode: "PAYMENT_EXPIRED" },
        }),
        ...(attempt.paymentId ? [prisma.payment.update({ where: { id: attempt.paymentId }, data: { status: "FAILED" } })] : []),
      ]);
      expired += 1;
    } else {
      try {
        let result;
        if (attempt.provider === "ZALOPAY") {
          const appId = env.ZALOPAY_APP_ID;
          const mac = createHmacSha256(`${appId}|${attempt.providerReference}|${env.ZALOPAY_KEY1}`, env.ZALOPAY_KEY1);
          const endpoint = process.env.ZALOPAY_QUERY_ENDPOINT || String(env.ZALOPAY_ENDPOINT).replace(/\/create(?:\?.*)?$/, "/query");
          const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ app_id: Number(appId), app_trans_id: attempt.providerReference, mac }) });
          const raw = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error("ZaloPay query failed");
          result = { pending: raw.is_processing || Number(raw.return_code) === 3 || Number(raw.return_code) === 0, succeeded: Number(raw.return_code) === 1, failed: Number(raw.return_code) === 2, amount: Number(raw.amount || attempt.amount), transaction: raw.zp_trans_id, raw };
        } else {
          result = await queryVnpayPayment({ providerReference: attempt.providerReference, transactionDate: attempt.providerPayload?.vnp_CreateDate || formatVnpayDate(attempt.createdAt), orderInfo: attempt.providerPayload?.vnp_OrderInfo || attempt.description });
        }
        if (result.succeeded || result.failed) {
          await processVerifiedCallback({ provider: attempt.provider, eventKey: `RECON-${attempt.id}-${result.transaction || result.raw?.return_code}`, providerReference: attempt.providerReference, providerTransaction: result.transaction, amount: result.amount || attempt.amount, succeeded: result.succeeded, payload: result.raw });
          reconciled += 1;
        } else await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { lastReconciledAt: now, providerPayload: result.raw, reconciliationFailures: 0 } });
      } catch (error) {
        providerErrors += 1;
        await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { lastReconciledAt: now, reconciliationFailures: { increment: 1 }, failureMessage: `Reconciliation: ${String(error.message || error).slice(0, 450)}` } });
      }
    }
  }
  return { scanned: attempts.length, expired, reconciled, providerErrors, pending: attempts.length - expired - reconciled };
}

async function reconcilePendingAttempts({ limit = 50, trigger = "MANUAL" } = {}) {
  const run = await prisma.paymentReconciliationRun.create({ data: { trigger } });
  try {
    const result = await reconcilePendingAttemptsCore({ limit });
    await prisma.paymentReconciliationRun.update({ where: { id: run.id }, data: { status: "COMPLETED", ...result, completedAt: new Date() } });
    return { ...result, runId: run.id };
  } catch (error) {
    await prisma.paymentReconciliationRun.update({ where: { id: run.id }, data: { status: "FAILED", errorMessage: String(error.message || error).slice(0, 500), completedAt: new Date() } });
    throw error;
  }
}

async function listReconciliationRuns({ limit = 20 } = {}) {
  return prisma.paymentReconciliationRun.findMany({ orderBy: { startedAt: "desc" }, take: Math.min(100, Math.max(1, Number(limit) || 20)) });
}

async function createZaloPayOrder({ orderId, amount, description }) {
  requireConfig({
    ZALOPAY_APP_ID: env.ZALOPAY_APP_ID,
    ZALOPAY_KEY1: env.ZALOPAY_KEY1,
    ZALOPAY_ENDPOINT: env.ZALOPAY_ENDPOINT,
    ZALOPAY_CALLBACK_URL: env.ZALOPAY_CALLBACK_URL,
    ZALOPAY_REDIRECT_URL: env.ZALOPAY_REDIRECT_URL,
  });

  const appId = env.ZALOPAY_APP_ID;
  const appTime = Date.now();
  const safeOrderId = sanitizeOrderId(orderId);
  const appTransId = `${formatTransactionDate()}_${safeOrderId}`;
  const appUser = safeOrderId;
  const normalizedAmount = Math.round(Number(amount));
  const item = JSON.stringify([]);
  const embedData = JSON.stringify({ redirecturl: env.ZALOPAY_REDIRECT_URL });
  const paymentDescription = description || DEFAULT_DESCRIPTION;
  const bankCode = "";
  const macData = [appId, appTransId, appUser, normalizedAmount, appTime, embedData, item].join("|");
  const mac = createHmacSha256(macData, env.ZALOPAY_KEY1);

  const requestBody = new URLSearchParams({
    app_id: appId,
    app_user: appUser,
    app_time: String(appTime),
    amount: String(normalizedAmount),
    app_trans_id: appTransId,
    embed_data: embedData,
    item,
    description: paymentDescription,
    bank_code: bankCode,
    callback_url: env.ZALOPAY_CALLBACK_URL,
    mac,
  });

  const response = await fetch(env.ZALOPAY_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: requestBody,
  });
  const raw = await response.json().catch(() => ({}));

  if (!response.ok || Number(raw.return_code) !== 1 || !raw.order_url) {
    console.error("ZaloPay create order failed:", raw);
    throw {
      status: 502,
      code: "ZALOPAY_CREATE_FAILED",
      message: raw.return_message || "ZaloPay did not return a payment URL",
    };
  }

  return {
    orderUrl: raw.order_url,
    zpTransToken: raw.zp_trans_token,
    appTransId,
  };
}

function verifyZaloPayCallback(payload) {
  requireConfig({ ZALOPAY_KEY2: env.ZALOPAY_KEY2 });

  const data = String(payload?.data || "");
  const receivedMac = String(payload?.mac || "").toLowerCase();
  const expectedMac = createHmacSha256(data, env.ZALOPAY_KEY2);
  const valid = safelyCompareMac(receivedMac, expectedMac);

  if (!valid) {
    throw { status: 400, code: "ZALOPAY_INVALID_CALLBACK_MAC", message: "Invalid ZaloPay callback MAC" };
  }

  let callbackData = data;
  try {
    callbackData = JSON.parse(data);
  } catch {
    // Keep signed raw data for non-JSON callback payloads.
  }

  return callbackData;
}

export {
  authorizeOrderPayment,
  beginPaymentAttempt,
  createZaloPayOrder,
  markPaymentAttemptCreationFailed,
  markPaymentAttemptPending,
  processVerifiedCallback,
  reconcilePendingAttempts,
  listReconciliationRuns,
  verifyZaloPayCallback,
};
