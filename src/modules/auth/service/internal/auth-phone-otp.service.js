import crypto from "node:crypto";
import env from "@/config/env.js";
import { executeRedis } from "@/shared/redis/redis-store.js";
import { sendOtpSms } from "@/shared/services/sms.service.js";

const PURPOSES = new Set(["registration", "change-password", "set-phone"]);
const localChallenges = new Map();
const localCooldowns = new Map();

function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "");
}

function targetId(phone) {
  return crypto.createHash("sha256").update(normalizePhone(phone)).digest("hex");
}

function otpKey(phone, purpose) {
  return `roborock:auth:otp:${purpose}:${targetId(phone)}`;
}

function cooldownKey(phone, purpose) {
  return `${otpKey(phone, purpose)}:cooldown`;
}

function digestCode(phone, purpose, code) {
  return crypto.createHmac("sha256", env.JWT_SECRET).update(`${purpose}:${normalizePhone(phone)}:${code}`).digest("hex");
}

function assertPurpose(purpose) {
  if (!PURPOSES.has(purpose)) throw { status: 400, code: "OTP_PURPOSE_INVALID", message: "Mục đích OTP không hợp lệ." };
}

async function requestPhoneOtp({ phone, purpose }) {
  assertPurpose(purpose);
  const normalizedPhone = normalizePhone(phone);
  const cooldown = await executeRedis((redis) => redis.set(cooldownKey(normalizedPhone, purpose), "1", {
    NX: true,
    PX: env.OTP_RESEND_COOLDOWN_MS,
  }));
  const localMode = !cooldown.ok && env.NODE_ENV !== "production";
  if (!cooldown.ok && !localMode) throw { status: 503, code: "OTP_STORAGE_UNAVAILABLE", message: "Dịch vụ OTP tạm thời không khả dụng." };
  if (localMode) {
    const cooldownUntil = localCooldowns.get(cooldownKey(normalizedPhone, purpose)) || 0;
    if (cooldownUntil > Date.now()) throw { status: 429, code: "OTP_RESEND_TOO_SOON", message: "Vui lòng chờ trước khi yêu cầu mã OTP mới." };
    localCooldowns.set(cooldownKey(normalizedPhone, purpose), Date.now() + env.OTP_RESEND_COOLDOWN_MS);
  } else if (cooldown.value !== "OK") {
    throw { status: 429, code: "OTP_RESEND_TOO_SOON", message: "Vui lòng chờ trước khi yêu cầu mã OTP mới." };
  }

  const code = env.NODE_ENV !== "production" && env.OTP_DEVELOPMENT_CODE
    ? env.OTP_DEVELOPMENT_CODE
    : crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
  const payload = JSON.stringify({ digest: digestCode(normalizedPhone, purpose, code), attempts: 0 });
  const stored = await executeRedis((redis) => redis.set(otpKey(normalizedPhone, purpose), payload, { PX: env.OTP_TTL_MS }));
  if (!stored.ok && !localMode) throw { status: 503, code: "OTP_STORAGE_UNAVAILABLE", message: "Dịch vụ OTP tạm thời không khả dụng." };
  if (localMode) localChallenges.set(otpKey(normalizedPhone, purpose), { digest: digestCode(normalizedPhone, purpose, code), attempts: 0, expiresAt: Date.now() + env.OTP_TTL_MS });

  try {
    await sendOtpSms(normalizedPhone, code, purpose);
  } catch (error) {
    await executeRedis((redis) => redis.del([otpKey(normalizedPhone, purpose), cooldownKey(normalizedPhone, purpose)]));
    localChallenges.delete(otpKey(normalizedPhone, purpose));
    localCooldowns.delete(cooldownKey(normalizedPhone, purpose));
    throw error;
  }

  return {
    expiresInSeconds: Math.ceil(env.OTP_TTL_MS / 1000),
    resendAfterSeconds: Math.ceil(env.OTP_RESEND_COOLDOWN_MS / 1000),
    ...(env.NODE_ENV !== "production" && env.OTP_DEVELOPMENT_CODE ? { developmentCode: code } : {}),
  };
}

async function consumePhoneOtp({ phone, purpose, code }) {
  assertPurpose(purpose);
  const key = otpKey(phone, purpose);
  const expected = digestCode(phone, purpose, code);
  const result = await executeRedis((redis) => redis.eval(`
    local raw=redis.call('GET',KEYS[1])
    if not raw then return -1 end
    local data=cjson.decode(raw)
    if tonumber(data.attempts or 0) >= tonumber(ARGV[2]) then return -2 end
    if data.digest ~= ARGV[1] then
      data.attempts=tonumber(data.attempts or 0)+1
      local ttl=redis.call('PTTL',KEYS[1])
      if ttl > 0 then redis.call('SET',KEYS[1],cjson.encode(data),'PX',ttl) end
      return 0
    end
    redis.call('DEL',KEYS[1])
    return 1
  `, { keys: [key], arguments: [expected, String(env.OTP_MAX_ATTEMPTS)] }));
  if (!result.ok && env.NODE_ENV !== "production") {
    const challenge = localChallenges.get(key);
    if (!challenge || challenge.expiresAt <= Date.now()) {
      localChallenges.delete(key);
      throw { status: 400, code: "OTP_INVALID", message: "Mã OTP không đúng hoặc đã hết hạn." };
    }
    if (challenge.attempts >= env.OTP_MAX_ATTEMPTS) throw { status: 429, code: "OTP_ATTEMPTS_EXCEEDED", message: "Bạn đã nhập sai OTP quá nhiều lần. Vui lòng yêu cầu mã mới." };
    if (challenge.digest !== expected) {
      challenge.attempts += 1;
      throw { status: 400, code: "OTP_INVALID", message: "Mã OTP không đúng hoặc đã hết hạn." };
    }
    localChallenges.delete(key);
    return true;
  }
  if (!result.ok) throw { status: 503, code: "OTP_STORAGE_UNAVAILABLE", message: "Dịch vụ OTP tạm thời không khả dụng." };
  if (Number(result.value) === 1) return true;
  if (Number(result.value) === -2) throw { status: 429, code: "OTP_ATTEMPTS_EXCEEDED", message: "Bạn đã nhập sai OTP quá nhiều lần. Vui lòng yêu cầu mã mới." };
  throw { status: 400, code: "OTP_INVALID", message: "Mã OTP không đúng hoặc đã hết hạn." };
}

export { consumePhoneOtp, requestPhoneOtp };
