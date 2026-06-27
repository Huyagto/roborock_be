import jwt from "jsonwebtoken";
import env from "@/config/env.js";

function assertJwtConfig() {
  if (!env.JWT_SECRET) {
    throw new Error("Missing JWT_SECRET in .env");
  }

  if (!env.JWT_REFRESH_SECRET) {
    throw new Error("Missing JWT_REFRESH_SECRET in .env");
  }
}

function signAccessToken(payload) {
  assertJwtConfig();

  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES,
  });
}

function signRefreshToken(payload) {
  assertJwtConfig();

  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES,
  });
}

function signAuthTokens(payload) {
  return {
    accessToken: signAccessToken(payload),
    refreshToken: signRefreshToken(payload),
  };
}

function verifyAccessToken(token) {
  assertJwtConfig();
  return jwt.verify(token, env.JWT_SECRET);
}

function verifyRefreshToken(token) {
  assertJwtConfig();
  return jwt.verify(token, env.JWT_REFRESH_SECRET);
}

export {
  signAccessToken,
  signRefreshToken,
  signAuthTokens,
  verifyAccessToken,
  verifyRefreshToken,
};
