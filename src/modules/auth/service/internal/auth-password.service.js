import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import * as repo from "@/modules/auth/repository/auth.repository.js";
import env from "@/config/env.js";
import { sendPasswordResetCode } from "@/shared/services/mail.service.js";

const RESET_CODE_TTL_MS = 10 * 60 * 1000;
const INVALID_RESET_CODE_MESSAGE = "Mã xác nhận không hợp lệ hoặc đã hết hạn.";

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

export {
  changePassword,
  forgotPassword,
  resetPassword,
};
