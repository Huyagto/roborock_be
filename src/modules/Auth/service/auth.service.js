import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import * as repo from "@/modules/Auth/repository/auth.repository.js";
import { OAuth2Client } from "google-auth-library";
const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  
} from "@/config/jwt.js";
import env from "@/config/env.js";
import { sendPasswordResetCode } from "@/shared/services/mail.service.js";
import {
  ADMIN_PORTAL_ROLE_VALUES,
  ROLES,
  STAFF_PORTAL_ROLE_VALUES,
} from "@/shared/constants/roles.js";

const ROLE_GROUPS = {
  customer: [ROLES.CUSTOMER],
  staff: STAFF_PORTAL_ROLE_VALUES,
  admin: ADMIN_PORTAL_ROLE_VALUES,
};
const RESET_CODE_TTL_MS = 10 * 60 * 1000;
const INVALID_RESET_CODE_MESSAGE = "Mã xác nhận không hợp lệ hoặc đã hết hạn.";

function userDto(user) {
  const rolePermissions = user.role?.permissions?.map((item) => item.permission.key) || [];
  const userPermissions = user.permissions?.map((item) => item.permission.key) || [];

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role.name,
    permissions: [...new Set([...rolePermissions, ...userPermissions])].sort(),
  };
}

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

async function register({ fullName, email, password, phone }) {
  const existingUser = await repo.findUserByEmail(email);
  if (existingUser) {
    throw { status: 409, message: "Email already registered" };
  }

  const customerRole = await repo.findRoleByName("CUSTOMER");
  if (!customerRole) {
    throw { status: 500, message: "Default role CUSTOMER not found" };
  }

  const hashed = await bcrypt.hash(password, Number(env.BCRYPT_SALT_ROUNDS));
  const user = await repo.runTransaction(async (transaction) => {
    const createdUser = await repo.createUser({
      fullName,
      email,
      password: hashed,
      roleId: customerRole.id,
    }, transaction);

    await repo.createProfile({
      userId: createdUser.id,
      phone,
      address: "",
      isDefault: true,
    }, transaction);

    return createdUser;
  });

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: customerRole.name,
  };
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

async function getCurrentUser(userId) {
  const user = await repo.findUserById(Number(userId));
  if (!user || user.deletedAt) {
    throw { status: 404, message: "User not found" };
  }

  if (user.status !== "ACTIVE") {
    throw { status: 403, message: "Account is not active" };
  }

  return userDto(user);
}

async function changePassword(userId, { oldPassword, newPassword }) {
  const user = await repo.findUserById(Number(userId));
  if (!user || user.deletedAt) {
    throw { status: 404, message: "User not found" };
  }

  if (!user.password) {
    throw { status: 400, message: "This account uses social login" };
  }

  const ok = await bcrypt.compare(oldPassword, user.password);
  if (!ok) {
    throw { status: 400, message: "Current password is incorrect" };
  }

  const hashed = await bcrypt.hash(newPassword, Number(env.BCRYPT_SALT_ROUNDS));
  await repo.updateUser(user.id, { password: hashed });
  await repo.revokeAllRefreshTokens(user.id);

  return true;
}

async function forgotPassword({ email }) {
  const user = await repo.findUserByEmail(email);
  if (!user || user.deletedAt) return true;
  if (!user.password) {
    throw { status: 400, message: "Tài khoản này đang sử dụng đăng nhập Google." };
  }

  const code = crypto.randomInt(0, 1000000).toString().padStart(6, "0");
  const codeHash = await bcrypt.hash(code, Number(env.BCRYPT_SALT_ROUNDS));
  const now = new Date();

  await repo.runTransaction(async (transaction) => {
    await repo.invalidatePasswordResetCodes(user.id, now, transaction);
    await repo.createPasswordResetCode({
      userId: user.id,
      codeHash,
      expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
    }, transaction);
  });

  try {
    await sendPasswordResetCode(user.email, code);
  } catch (error) {
    console.error("Failed to send password reset email", error);
  }
  return true;
}

async function resetPassword({ email, code, newPassword }) {
  const user = await repo.findUserByEmail(email);
  if (!user || user.deletedAt || !user.password) {
    throw { status: 400, message: INVALID_RESET_CODE_MESSAGE };
  }

  const resetCode = await repo.findLatestValidPasswordResetCode(user.id);
  if (!resetCode || !(await bcrypt.compare(code, resetCode.codeHash))) {
    throw { status: 400, message: INVALID_RESET_CODE_MESSAGE };
  }

  const password = await bcrypt.hash(newPassword, Number(env.BCRYPT_SALT_ROUNDS));
  const usedAt = new Date();
  await repo.runTransaction(async (transaction) => {
    const consumed = await repo.consumePasswordResetCode(resetCode.id, usedAt, transaction);
    if (consumed.count !== 1) throw { status: 400, message: INVALID_RESET_CODE_MESSAGE };
    await repo.updateUser(user.id, { password }, transaction);
    await repo.revokeAllRefreshTokens(user.id, transaction);
  });

  return true;
}
async function loginWithGoogle({ token }, meta = {}) {
  const ticket = await googleClient.verifyIdToken({
    idToken: token,
    audience: env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();

  if (!payload?.email || !payload.email_verified) {
    throw { status: 401, message: "Google account is not verified" };
  }

  const customerRole = await repo.findRoleByName("CUSTOMER");
  if (!customerRole) {
    throw { status: 500, message: "Default role CUSTOMER not found" };
  }

  if (!payload.sub) {
    throw { status: 401, message: "Google account identifier is missing" };
  }

  const provider = "google";
  const linkedAccount = await repo.findOAuthAccount(provider, payload.sub);
  let user = linkedAccount?.user || await repo.findUserByEmail(payload.email);

  if (user && user.role?.name !== ROLES.CUSTOMER) {
    throw { status: 403, message: "Google login is only available for customer accounts" };
  }

  user = await repo.runTransaction(async (transaction) => {
    let resolvedUser = user;
    if (!resolvedUser) {
      const createdUser = await repo.createUser({
        fullName: payload.name || payload.email,
        email: payload.email,
        password: null,
        roleId: customerRole.id,
      }, transaction);

      await repo.createProfile(
        {
          userId: createdUser.id,
          phone: "",
          address: "",
          isDefault: true,
        },
        transaction
      );
      resolvedUser = createdUser;
    }

    await repo.upsertOAuthAccount({
      userId: resolvedUser.id,
      provider,
      providerUid: payload.sub,
    }, transaction);
    return repo.findUserById(resolvedUser.id);
  });

  const { accessToken, refreshToken } = await issueTokens(user, meta);

  return {
    accessToken,
    refreshToken,
    user: userDto(user),
  };
}

export {
  register,
  login,
  loginAs,
  loginWithGoogle,
  refreshAuthTokens,
  logout,
  logoutAll,
  getCurrentUser,
  changePassword,
  forgotPassword,
  resetPassword,
};
