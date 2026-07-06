import env from "@/config/env.js";
import prisma from "@/config/prisma.js";
import { BACKOFFICE_ROLE_VALUES, ROLES } from "@/shared/constants/roles.js";
import {
  createHmacSha256,
  formatTransactionDate,
  sanitizeOrderId,
  safelyCompareMac,
} from "@/modules/payment/utils/zalopay.util.js";

const DEFAULT_DESCRIPTION = "Thanh toan don hang Roborock";
const PAYABLE_ORDER_STATUSES = new Set([
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "PREPARING",
  "READY_TO_SHIP",
  "SHIPPING",
]);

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

  console.log({
    app_id: appId,
    app_trans_id: appTransId,
    app_user: appUser,
    app_time: appTime,
    amount: normalizedAmount,
    embed_data: embedData,
    item,
    callback_url: env.ZALOPAY_CALLBACK_URL,
    description: paymentDescription,
    bank_code: bankCode,
    macData,
  });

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
      details: raw,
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

  console.log("ZaloPay callback verified:", callbackData);
  return callbackData;
}

export { authorizeOrderPayment, createZaloPayOrder, verifyZaloPayCallback };
