import { BACKOFFICE_ROLE_VALUES } from "@/shared/constants/roles.js";

const DEFAULT_DESCRIPTION = "Thanh toan don hang Roborock";
const PAYABLE_ORDER_STATUSES = new Set([
  "AWAITING_DEPOSIT",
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

function normalizeIdempotencyKey(value, provider, orderReferenceId) {
  const supplied = String(value || "").trim();
  if (supplied) return supplied.slice(0, 120);
  return `${provider}:${orderReferenceId}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}

export {
  DEFAULT_DESCRIPTION,
  PAYABLE_ORDER_STATUSES,
  TERMINAL_ATTEMPT_STATUSES,
  assertRequestedAmount,
  isBackofficeRole,
  normalizeIdempotencyKey,
  normalizeRequestedOrderId,
  requireConfig,
};
