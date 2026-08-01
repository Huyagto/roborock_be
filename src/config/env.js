import dotenv from "dotenv";

dotenv.config();

const configuredCorsOrigins = String(process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);
if (process.env.NODE_ENV === "production" && !configuredCorsOrigins.length) {
  throw new Error("CORS_ORIGINS is required in production");
}
if (configuredCorsOrigins.includes("*")) {
  throw new Error("CORS_ORIGINS cannot contain '*' when credentials are enabled");
}

const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: process.env.PORT || 5000,
  CORS_ORIGINS: configuredCorsOrigins.length
    ? configuredCorsOrigins
    : ["http://localhost:3000", "http://127.0.0.1:3000"],
  REQUEST_LOGGING: process.env.REQUEST_LOGGING === "true",
  ERROR_LOG_STDOUT: process.env.ERROR_LOG_STDOUT !== "false",
  SSE_MAX_CONNECTIONS_PER_USER: Number(process.env.SSE_MAX_CONNECTIONS_PER_USER || 3),
  SSE_MAX_CONNECTIONS_TOTAL: Number(process.env.SSE_MAX_CONNECTIONS_TOTAL || 1000),
  SSE_MAX_CONNECTION_MS: Number(process.env.SSE_MAX_CONNECTION_MS || 2 * 60 * 60 * 1000),
  REDIS_URL: process.env.REDIS_URL || "",
  REDIS_REALTIME_CHANNEL: process.env.REDIS_REALTIME_CHANNEL || "roborock:realtime:v1",
  PASSWORD_RESET_CODE_TTL_MS: Number(process.env.PASSWORD_RESET_CODE_TTL_MS || 10 * 60 * 1000),
  PASSWORD_RESET_MAX_ATTEMPTS: Number(process.env.PASSWORD_RESET_MAX_ATTEMPTS || 5),
  OTP_TTL_MS: Number(process.env.OTP_TTL_MS || 5 * 60 * 1000),
  OTP_MAX_ATTEMPTS: Number(process.env.OTP_MAX_ATTEMPTS || 5),
  OTP_RESEND_COOLDOWN_MS: Number(process.env.OTP_RESEND_COOLDOWN_MS || 60 * 1000),
  OTP_DEVELOPMENT_CODE: process.env.OTP_DEVELOPMENT_CODE || "",
  SMS_OTP_WEBHOOK_URL: process.env.SMS_OTP_WEBHOOK_URL || "",
  SMS_OTP_WEBHOOK_TOKEN: process.env.SMS_OTP_WEBHOOK_TOKEN || "",
  SMS_OTP_TIMEOUT_MS: Number(process.env.SMS_OTP_TIMEOUT_MS || 10_000),
  PAYMENT_RECONCILIATION_ENABLED: process.env.PAYMENT_RECONCILIATION_ENABLED !== "false",
  PAYMENT_RECONCILIATION_CRON: process.env.PAYMENT_RECONCILIATION_CRON || "*/10 * * * *",

  JWT_SECRET: process.env.JWT_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET,

  JWT_ACCESS_EXPIRES: process.env.JWT_ACCESS_EXPIRES || "15m",

  JWT_REFRESH_EXPIRES: process.env.JWT_REFRESH_EXPIRES || "7d",

  AUTH_REFRESH_COOKIE_NAME:
    process.env.AUTH_REFRESH_COOKIE_NAME || "roborock_refresh_token",
  AUTH_COOKIE_SECURE: process.env.AUTH_COOKIE_SECURE === "true",
  AUTH_COOKIE_SAME_SITE: process.env.AUTH_COOKIE_SAME_SITE || "lax",

  BCRYPT_SALT_ROUNDS: Number(process.env.BCRYPT_SALT_ROUNDS || 10),
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: Number(process.env.SMTP_PORT || 587),
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASS: process.env.SMTP_PASS,
  MAIL_FROM: process.env.MAIL_FROM,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  CHAT_ASSISTANT_OPENAI_MODEL:
    process.env.CHAT_ASSISTANT_OPENAI_MODEL || process.env.SUPPORT_ASSISTANT_OPENAI_MODEL || "gpt-5.5",
  CHAT_ASSISTANT_EMBEDDING_MODEL:
    process.env.CHAT_ASSISTANT_EMBEDDING_MODEL || "text-embedding-3-small",
  CHAT_ASSISTANT_EMBEDDING_BATCH_SIZE: Number(
    process.env.CHAT_ASSISTANT_EMBEDDING_BATCH_SIZE || 64,
  ),
  CHAT_ASSISTANT_RAG_TOP_K: Number(process.env.CHAT_ASSISTANT_RAG_TOP_K || 6),
  CHAT_ASSISTANT_RAG_CANDIDATE_LIMIT: Number(
    process.env.CHAT_ASSISTANT_RAG_CANDIDATE_LIMIT || 600,
  ),
  CHAT_ASSISTANT_MAX_CHUNK_CHARS: Number(process.env.CHAT_ASSISTANT_MAX_CHUNK_CHARS || 900),
  CHAT_ASSISTANT_CHUNK_OVERLAP: Number(process.env.CHAT_ASSISTANT_CHUNK_OVERLAP || 140),
  SUPPORT_ASSISTANT_AI_MODE:
    (process.env.SUPPORT_ASSISTANT_AI_MODE || "ON_DEMAND").toUpperCase(),
  SUPPORT_ASSISTANT_OPENAI_MODEL:
    process.env.SUPPORT_ASSISTANT_OPENAI_MODEL || "gpt-5.5",
  SUPPORT_ASSISTANT_OPENAI_TRIGGER_CHARS: Number(
    process.env.SUPPORT_ASSISTANT_OPENAI_TRIGGER_CHARS || 220,
  ),

  ZALOPAY_APP_ID: process.env.ZALOPAY_APP_ID,
  ZALOPAY_KEY1: process.env.ZALOPAY_KEY1,
  ZALOPAY_KEY2: process.env.ZALOPAY_KEY2,
  ZALOPAY_ENDPOINT: process.env.ZALOPAY_ENDPOINT,
  ZALOPAY_CALLBACK_URL: process.env.ZALOPAY_CALLBACK_URL,
  ZALOPAY_REDIRECT_URL: process.env.ZALOPAY_REDIRECT_URL,

  VNPAY_TMN_CODE: process.env.VNPAY_TMN_CODE,
  VNPAY_HASH_SECRET: process.env.VNPAY_HASH_SECRET,
  VNPAY_URL: process.env.VNPAY_URL,
  VNPAY_RETURN_URL: process.env.VNPAY_RETURN_URL,
  VNPAY_IPN_URL: process.env.VNPAY_IPN_URL,

  GHN_BASE_URL: process.env.GHN_BASE_URL || "https://online-gateway.ghn.vn/shiip/public-api",
  GHN_TOKEN: process.env.GHN_TOKEN,
  GHN_SHOP_ID_MAP: process.env.GHN_SHOP_ID_MAP,
  SHIPPING_PROVIDER: (process.env.SHIPPING_PROVIDER || "MOCK").toUpperCase(),
};

export default env;
