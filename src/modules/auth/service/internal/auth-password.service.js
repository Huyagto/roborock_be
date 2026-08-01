import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import * as repo from "@/modules/auth/repository/auth.repository.js";
import env from "@/config/env.js";
import { sendPasswordResetCode } from "@/shared/services/mail.service.js";
import { executeRedis } from "@/shared/redis/redis-store.js";
import { consumePhoneOtp, requestPhoneOtp } from "./auth-phone-otp.service.js";

const RESET_CODE_TTL_MS = Number(env.PASSWORD_RESET_CODE_TTL_MS || 10 * 60 * 1000);
const RESET_CODE_MAX_ATTEMPTS = Number(env.PASSWORD_RESET_MAX_ATTEMPTS || 5);
const INVALID_RESET_CODE_MESSAGE = "Mã xác nhận không hợp lệ hoặc đã hết hạn.";

function resetCodeKey(userId) {
  return `roborock:auth:password-reset:${Number(userId)}`;
}

function resetAttemptsKey(userId) {
  return `${resetCodeKey(userId)}:attempts`;
}

async function cacheResetCode(userId, resetCode) {
  await executeRedis((redis) => redis.set(resetCodeKey(userId), JSON.stringify(resetCode), { PX: RESET_CODE_TTL_MS }));
  await executeRedis((redis) => redis.del(resetAttemptsKey(userId)));
}

async function readCachedResetCode(userId) {
  const result = await executeRedis((redis) => redis.get(resetCodeKey(userId)));
  if (!result.ok || !result.value) return null;
  try {
    return JSON.parse(result.value);
  } catch {
    return null;
  }
}

async function recordInvalidResetAttempt(userId) {
  const result = await executeRedis((redis) => redis.eval(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; return n",
    { keys: [resetAttemptsKey(userId)], arguments: [String(RESET_CODE_TTL_MS)] },
  ));
  return result.ok ? Number(result.value) : 0;
}

async function readResetAttempts(userId) {
  const result = await executeRedis((redis) => redis.get(resetAttemptsKey(userId)));
  return result.ok ? Number(result.value || 0) : 0;
}

async function clearCachedResetCode(userId) {
  await executeRedis((redis) => redis.del([resetCodeKey(userId), resetAttemptsKey(userId)]));
}

async function requestChangePasswordOtp(userId) {
  const user = await repo.findUserById(Number(userId));
  if (!user || user.deletedAt) throw { status: 404, message: "Không tìm thấy tài khoản." };
  const phone = user.profiles?.find((profile) => profile.isDefault)?.phone || user.profiles?.[0]?.phone;
  if (!phone) throw { status: 400, code: "PHONE_REQUIRED", message: "Tài khoản chưa có số điện thoại để nhận OTP." };
  return requestPhoneOtp({ phone, purpose: "change-password" });
}

async function changePassword(userId, { oldPassword, newPassword, otpCode }) {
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

  const phone = user.profiles?.find((profile) => profile.isDefault)?.phone || user.profiles?.[0]?.phone;
  if (!phone) throw { status: 400, code: "PHONE_REQUIRED", message: "Tài khoản chưa có số điện thoại để xác thực OTP." };
  await consumePhoneOtp({ phone, purpose: "change-password", code: otpCode });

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

  const resetCode = await repo.runTransaction(async (transaction) => {
    await repo.invalidatePasswordResetCodes(user.id, now, transaction);
    return repo.createPasswordResetCode({
      userId: user.id,
      codeHash,
      expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
    }, transaction);
  });
  await cacheResetCode(user.id, { id: resetCode?.id, codeHash });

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

  if (await readResetAttempts(user.id) >= RESET_CODE_MAX_ATTEMPTS) {
    throw { status: 429, code: "RESET_CODE_ATTEMPTS_EXCEEDED", message: "Bạn đã nhập sai quá nhiều lần. Vui lòng yêu cầu mã mới." };
  }

  const resetCode = await readCachedResetCode(user.id)
    || await repo.findLatestValidPasswordResetCode(user.id);
  if (!resetCode || !(await bcrypt.compare(code, resetCode.codeHash))) {
    const attempts = await recordInvalidResetAttempt(user.id);
    if (attempts >= RESET_CODE_MAX_ATTEMPTS) {
      throw { status: 429, code: "RESET_CODE_ATTEMPTS_EXCEEDED", message: "Bạn đã nhập sai quá nhiều lần. Vui lòng yêu cầu mã mới." };
    }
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
  await clearCachedResetCode(user.id);

  return true;
}

export {
  changePassword,
  requestChangePasswordOtp,
  forgotPassword,
  resetPassword,
};
