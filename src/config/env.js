import dotenv from "dotenv";

dotenv.config();

const env = {
  PORT: process.env.PORT || 5000,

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

  ZALOPAY_APP_ID: process.env.ZALOPAY_APP_ID,
  ZALOPAY_KEY1: process.env.ZALOPAY_KEY1,
  ZALOPAY_KEY2: process.env.ZALOPAY_KEY2,
  ZALOPAY_ENDPOINT: process.env.ZALOPAY_ENDPOINT,
  ZALOPAY_CALLBACK_URL: process.env.ZALOPAY_CALLBACK_URL,
  ZALOPAY_REDIRECT_URL: process.env.ZALOPAY_REDIRECT_URL,
};

export default env;
