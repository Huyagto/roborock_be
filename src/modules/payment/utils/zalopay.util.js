import crypto from "node:crypto";

function createHmacSha256(data, key) {
  return crypto.createHmac("sha256", key).update(data).digest("hex");
}

function formatTransactionDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}${value.month}${value.day}`;
}

function sanitizeOrderId(orderId, maxLength = 32) {
  const sanitized = String(orderId || "customer")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, maxLength);

  return sanitized || "customer";
}

function safelyCompareMac(receivedMac, expectedMac) {
  const receivedBuffer = Buffer.from(String(receivedMac || "").toLowerCase(), "utf8");
  const expectedBuffer = Buffer.from(String(expectedMac || "").toLowerCase(), "utf8");

  return receivedBuffer.length === expectedBuffer.length
    && crypto.timingSafeEqual(receivedBuffer, expectedBuffer);
}

export { createHmacSha256, formatTransactionDate, safelyCompareMac, sanitizeOrderId };
