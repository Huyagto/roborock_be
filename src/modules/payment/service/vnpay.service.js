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

async function queryVnpayPayment({ providerReference, transactionDate, orderInfo, ipAddress = "127.0.0.1" }) {
  requireVnpayConfig();
  const createDate = formatVnpayDate();
  const params = {
    vnp_RequestId: `${Date.now()}`.slice(-12), vnp_Version: "2.1.0", vnp_Command: "querydr",
    vnp_TmnCode: env.VNPAY_TMN_CODE, vnp_TxnRef: String(providerReference),
    vnp_TransactionDate: transactionDate, vnp_CreateDate: createDate,
    vnp_IpAddr: normalizeClientIp(ipAddress), vnp_OrderInfo: orderInfo || `Query ${providerReference}`,
  };
  const signData = [params.vnp_RequestId, params.vnp_Version, params.vnp_Command, params.vnp_TmnCode, params.vnp_TxnRef, params.vnp_TransactionDate, params.vnp_CreateDate, params.vnp_IpAddr, params.vnp_OrderInfo].join("|");
  params.vnp_SecureHash = createVnpaySecureHash(signData, env.VNPAY_HASH_SECRET);
  const endpoint = process.env.VNPAY_QUERY_URL || "https://sandbox.vnpayment.vn/merchant_webapi/api/transaction";
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) });
  const raw = await response.json().catch(() => ({}));
  if (!response.ok) throw { status: 502, code: "VNPAY_QUERY_FAILED", message: "VNPAY query request failed" };
  const responseSignData = [raw.vnp_ResponseId, raw.vnp_Command, raw.vnp_ResponseCode, raw.vnp_Message, raw.vnp_TmnCode, raw.vnp_TxnRef, raw.vnp_Amount, raw.vnp_BankCode, raw.vnp_PayDate, raw.vnp_TransactionNo, raw.vnp_TransactionType, raw.vnp_TransactionStatus, raw.vnp_OrderInfo, raw.vnp_PromotionCode, raw.vnp_PromotionAmount].map((value) => value ?? "").join("|");
  const valid = safelyCompareHash(raw.vnp_SecureHash, createVnpaySecureHash(responseSignData, env.VNPAY_HASH_SECRET));
  if (!valid) throw { status: 502, code: "VNPAY_QUERY_INVALID_SIGNATURE", message: "Invalid VNPAY query response signature" };
  return { pending: raw.vnp_ResponseCode === "00" && ["01", "05", "06"].includes(raw.vnp_TransactionStatus), succeeded: raw.vnp_ResponseCode === "00" && raw.vnp_TransactionStatus === "00", failed: raw.vnp_ResponseCode === "00" && !["00", "01", "05", "06"].includes(raw.vnp_TransactionStatus), amount: Number(raw.vnp_Amount || 0) / 100, transaction: raw.vnp_TransactionNo, raw };
}

export { createVnpayPayment, queryVnpayPayment, verifyVnpayCallback };
