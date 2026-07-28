import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import * as repo from "@/modules/auth/repository/auth.repository.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "@/config/jwt.js";
import {
  ADMIN_PORTAL_ROLE_VALUES,
  ROLES,
  STAFF_PORTAL_ROLE_VALUES,
} from "@/shared/constants/roles.js";
import { userDto } from "./auth-user.dto.js";

const ROLE_GROUPS = {
  customer: [ROLES.CUSTOMER],
  staff: STAFF_PORTAL_ROLE_VALUES,
  admin: ADMIN_PORTAL_ROLE_VALUES,
};

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function getRefreshExpiresAt(refreshToken) {
  const payload = verifyRefreshToken(refreshToken);
  return new Date(Number(payload.exp) * 1000);
}

function generateTokens(user) {
  return {
    accessToken: signAccessToken({
      sub: user.id,
      role: user.role.name,
    }),
    refreshToken: signRefreshToken({
      sub: user.id,
      jti: crypto.randomUUID(),
    }),
  };
}

async function issueTokens(user, meta = {}) {
  const tokens = generateTokens(user);

  await repo.createRefreshToken({
    userId: user.id,
    tokenHash: hashToken(tokens.refreshToken),
    userAgent: meta.userAgent || null,
    ipAddress: meta.ipAddress || null,
    expiresAt: getRefreshExpiresAt(tokens.refreshToken),
  });

  return tokens;
}

async function loginAs(group, { email, password }, meta = {}) {
  const allowedRoles = ROLE_GROUPS[group];
  const user = await repo.findUserByEmail(email);

  if (!user || !allowedRoles.includes(user.role.name)) {
    throw { status: 401, message: "Invalid credentials" };
  }

  if (user.status !== "ACTIVE") {
    throw { status: 403, message: "Account is not active" };
  }

  if (!user.password) {
    throw { status: 400, message: "This account uses social login" };
  }

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) {
    throw { status: 401, message: "Invalid credentials" };
  }

  const { accessToken, refreshToken } = await issueTokens(user, meta);

  return {
    accessToken,
    refreshToken,
    user: userDto(user),
  };
}

async function login({ email, password }, meta = {}) {
  const user = await repo.findUserByEmail(email);

  if (!user) {
    throw { status: 401, message: "Invalid credentials" };
  }

  if (user.status !== "ACTIVE") {
    throw { status: 403, message: "Account is not active" };
  }

  if (!user.password) {
    throw { status: 400, message: "This account uses social login" };
  }

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) {
    throw { status: 401, message: "Invalid credentials" };
  }

  const { accessToken, refreshToken } = await issueTokens(user, meta);

  return {
    accessToken,
    refreshToken,
    user: userDto(user),
  };
}

async function refreshAuthTokens(refreshToken, meta = {}) {
  let payload;

  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw { status: 401, message: "Invalid refresh token" };
  }

  const session = await repo.findActiveRefreshToken(hashToken(refreshToken));
  if (!session || session.userId !== Number(payload.sub)) {
    throw { status: 401, message: "Invalid refresh token" };
  }

  const user = session.user;
  if (user.status !== "ACTIVE") {
    throw { status: 403, message: "Account is not active" };
  }

  await repo.revokeRefreshToken(hashToken(refreshToken));
  const { accessToken, refreshToken: nextRefreshToken } = await issueTokens(user, meta);

  return {
    accessToken,
    refreshToken: nextRefreshToken,
    user: userDto(user),
  };
}

async function logout(refreshToken) {
  await repo.revokeRefreshToken(hashToken(refreshToken));
  return true;
}

async function logoutAll(userId) {
  await repo.revokeAllRefreshTokens(userId);
  return true;
}

export {
  issueTokens,
  login,
  loginAs,
  logout,
  logoutAll,
  refreshAuthTokens,
};
