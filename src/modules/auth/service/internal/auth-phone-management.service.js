import * as repo from "@/modules/auth/repository/auth.repository.js";
import { invalidate } from "@/shared/cache/memory-cache.js";
import { consumePhoneOtp, requestPhoneOtp } from "./auth-phone-otp.service.js";

async function assertPhoneAvailable(userId, phone) {
  const existing = await repo.findUserByPhone(phone);
  if (existing && Number(existing.id) !== Number(userId)) {
    throw { status: 409, code: "PHONE_ALREADY_REGISTERED", message: "Số điện thoại đã được tài khoản khác sử dụng." };
  }
}

async function requestAccountPhoneOtp(userId, { phone }) {
  await assertPhoneAvailable(userId, phone);
  return requestPhoneOtp({ phone, purpose: "set-phone" });
}

async function confirmAccountPhone(userId, { phone, otpCode }) {
  await assertPhoneAvailable(userId, phone);
  await consumePhoneOtp({ phone, purpose: "set-phone", code: otpCode });
  const user = await repo.updateUser(Number(userId), { phone });
  invalidate(`auth:user:${Number(userId)}`);
  invalidate(`auth:access:${Number(userId)}`);
  return { id: user.id, phone: user.phone };
}

export { confirmAccountPhone, requestAccountPhoneOtp };
