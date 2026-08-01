import { z } from "zod";

const registerSchema = z.object({
  fullName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().regex(/^0\d{9}$/, "Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0"),
  password: z.string().min(6),
  otpCode: z.string().regex(/^\d{6}$/, "Mã OTP phải gồm đúng 6 chữ số"),
});

const registrationOtpSchema = z.object({
  email: z.string().email(),
  phone: z.string().regex(/^0\d{9}$/, "Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0"),
});
const accountPhoneOtpSchema = z.object({
  phone: z.string().regex(/^0\d{9}$/, "Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0"),
});
const accountPhoneConfirmSchema = accountPhoneOtpSchema.extend({
  otpCode: z.string().regex(/^\d{6}$/, "Mã OTP phải gồm đúng 6 chữ số"),
});

// Dùng chung cho cả 3 endpoint login/customer, /staff, /admin
const loginSchema = z.object({
  email:    z.string().email(),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
}).default({});

// Thêm mới — dùng cho POST /logout
const logoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
}).default({});

const changePasswordSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(6),
  otpCode: z.string().regex(/^\d{6}$/, "Mã OTP phải gồm đúng 6 chữ số"),
});
const googleLoginSchema = z.object({
  token: z.string().min(1),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/, "Mã xác nhận phải gồm đúng 6 chữ số"),
  newPassword: z.string().min(6),
});
export {
  registerSchema,
  registrationOtpSchema,
  loginSchema,
  refreshSchema,
  logoutSchema,
  changePasswordSchema,
  googleLoginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  accountPhoneOtpSchema,
  accountPhoneConfirmSchema,
};
