import env from "@/config/env.js";
import {
  createSignedQuery,
  createVnpaySecureHash,
  formatVnpayDate,
  normalizeClientIp,
  safelyCompareHash,
} from "@/modules/payment/utils/vnpay.util.js";

const DEFAULT_DESCRIPTION = "Thanh toán đơn hàng Roborock";

function requireVnpayConfig() {
  const config = {
    VNPAY_TMN_CODE: env.VNPAY_TMN_CODE,
    VNPAY_HASH_SECRET: env.VNPAY_HASH_SECRET,
    VNPAY_URL: env.VNPAY_URL,
    VNPAY_RETURN_URL: env.VNPAY_RETURN_URL,
  };
  const missing = Object.entries(config).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) {
    throw {
      status: 500,
      code: "VNPAY_CONFIG_MISSING",
      message: `Missing VNPAY configuration: ${missing.join(", ")}`,
    };
  }
}

function createVnpayPayment({ orderId, amount, description, ipAddress }) {
  requireVnpayConfig();

  const normalizedAmount = Math.round(Number(amount));
  const params = {
    vnp_Amount: normalizedAmount * 100,
    vnp_Command: "pay",
    vnp_CreateDate: formatVnpayDate(),
    vnp_CurrCode: "VND",
    vnp_IpAddr: normalizeClientIp(ipAddress),
    vnp_Locale: "vn",
    vnp_OrderInfo: description || DEFAULT_DESCRIPTION,
    vnp_OrderType: "other",
    vnp_ReturnUrl: env.VNPAY_RETURN_URL,
    vnp_TmnCode: env.VNPAY_TMN_CODE,
    vnp_TxnRef: String(orderId),
    vnp_Version: "2.1.0",
  };
  const signData = createSignedQuery(params);
  console.log("VNPAY signData:", signData);
  const secureHash = createVnpaySecureHash(signData, env.VNPAY_HASH_SECRET);
  const separator = env.VNPAY_URL.includes("?") ? "&" : "?";

  return { paymentUrl: `${env.VNPAY_URL}${separator}${signData}&vnp_SecureHash=${secureHash}` };
}

function verifyVnpayCallback(query = {}) {
  requireVnpayConfig();

  const { vnp_SecureHash: receivedHash, vnp_SecureHashType, ...signedParams } = query;
  void vnp_SecureHashType;
  const signData = createSignedQuery(signedParams);
  const expectedHash = createVnpaySecureHash(signData, env.VNPAY_HASH_SECRET);
  const valid = safelyCompareHash(receivedHash, expectedHash);

  return {
    valid,
    responseCode: query.vnp_ResponseCode || null,
    transactionStatus: query.vnp_TransactionStatus || null,
    transactionReference: query.vnp_TxnRef || null,
    transactionNumber: query.vnp_TransactionNo || null,
    amount: query.vnp_Amount == null ? null : Number(query.vnp_Amount) / 100,
  };
}

export { createVnpayPayment, verifyVnpayCallback };
