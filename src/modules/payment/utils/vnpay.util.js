import crypto from "node:crypto";

function formatVnpayDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}${value.month}${value.day}${value.hour}${value.minute}${value.second}`;
}

function encodeValue(value) {
  return encodeURIComponent(String(value))
    .replace(/%20/g, "+")
    .replace(/[!'()*]/g, (character) => (
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`
    ));
}

function createSignedQuery(params) {
  return Object.entries(params)
    .filter(([key, value]) => (
      key !== "vnp_SecureHash"
      && key !== "vnp_SecureHashType"
      && value !== undefined
      && value !== null
      && value !== ""
    ))
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${encodeValue(key)}=${encodeValue(value)}`)
    .join("&");
}

function createVnpaySecureHash(signData, secret) {
  return crypto.createHmac("sha512", secret).update(signData).digest("hex");
}

function safelyCompareHash(receivedHash, expectedHash) {
  const received = Buffer.from(String(receivedHash || "").toLowerCase(), "utf8");
  const expected = Buffer.from(String(expectedHash || "").toLowerCase(), "utf8");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

function normalizeClientIp(value) {
  const ip = String(value || "127.0.0.1").split(",")[0].trim();
  return ip.replace(/^::ffff:/, "") || "127.0.0.1";
}

export {
  createSignedQuery,
  createVnpaySecureHash,
  formatVnpayDate,
  normalizeClientIp,
  safelyCompareHash,
};
