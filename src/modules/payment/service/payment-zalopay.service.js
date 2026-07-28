import env from "@/config/env.js";
import {
  createHmacSha256,
  formatTransactionDate,
  sanitizeOrderId,
  safelyCompareMac,
} from "@/modules/payment/utils/zalopay.util.js";
import {
  DEFAULT_DESCRIPTION,
  requireConfig,
} from "./payment.shared.js";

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
  createZaloPayOrder,
  verifyZaloPayCallback,
};
