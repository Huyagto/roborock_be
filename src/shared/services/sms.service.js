import env from "@/config/env.js";

async function sendOtpSms(phone, code, purpose) {
  if (!env.SMS_OTP_WEBHOOK_URL) {
    if (env.NODE_ENV !== "production" && env.OTP_DEVELOPMENT_CODE) return true;
    throw { status: 503, code: "SMS_NOT_CONFIGURED", message: "Dịch vụ gửi OTP qua SMS chưa được cấu hình." };
  }

  const response = await fetch(env.SMS_OTP_WEBHOOK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(env.SMS_OTP_WEBHOOK_TOKEN ? { Authorization: `Bearer ${env.SMS_OTP_WEBHOOK_TOKEN}` } : {}),
    },
    body: JSON.stringify({ phone, code, purpose }),
    signal: AbortSignal.timeout(env.SMS_OTP_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw { status: 502, code: "SMS_DELIVERY_FAILED", message: "Không thể gửi OTP qua SMS. Vui lòng thử lại." };
  }
  return true;
}

export { sendOtpSms };
