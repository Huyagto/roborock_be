import express from "express";
import * as controller from "@/modules/auth/controller/auth.controller.js";
import * as validation from "@/modules/auth/validation/auth.validation.js";
import { authMiddleware, createRateLimiter, validate } from "@/middleware/index.js";

const router = express.Router();
const loginLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 15, code: "AUTH_RATE_LIMITED" });
const recoveryLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 8, code: "RECOVERY_RATE_LIMITED" });
const otpLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 8, code: "OTP_RATE_LIMITED" });

// Register
router.post('/register/request-otp', otpLimiter, validate(validation.registrationOtpSchema), controller.requestRegistrationOtp);
router.post('/register', validate(validation.registerSchema), controller.register);

router.post('/login', loginLimiter, validate(validation.loginSchema), controller.login);

// Login theo nhóm
router.post('/login/customer', loginLimiter, validate(validation.loginSchema), controller.loginCustomer);
router.post('/login/staff',    loginLimiter, validate(validation.loginSchema), controller.loginStaff);
router.post('/login/admin',    loginLimiter, validate(validation.loginSchema), controller.loginAdmin);

// Refresh & Logout
router.post('/refresh',     validate(validation.refreshSchema), controller.refresh);
router.post('/logout',      validate(validation.logoutSchema),  controller.logout);
router.post('/logout-all',  authMiddleware,                     controller.logoutAll);

// Current session
router.get('/me', authMiddleware, controller.me);
router.get('/permissions', authMiddleware, controller.permissions);
router.get('/events', authMiddleware, controller.events);
router.patch(
  '/change-password',
  authMiddleware,
  validate(validation.changePasswordSchema),
  controller.changePassword
);
router.post('/change-password/request-otp', authMiddleware, otpLimiter, controller.requestChangePasswordOtp);
router.post('/phone/request-otp', authMiddleware, otpLimiter, validate(validation.accountPhoneOtpSchema), controller.requestAccountPhoneOtp);
router.patch('/phone', authMiddleware, otpLimiter, validate(validation.accountPhoneConfirmSchema), controller.confirmAccountPhone);
router.post("/google", loginLimiter, validate(validation.googleLoginSchema), controller.googleLogin);
router.post('/forgot-password', recoveryLimiter, validate(validation.forgotPasswordSchema), controller.forgotPassword);
router.post('/reset-password', recoveryLimiter, validate(validation.resetPasswordSchema), controller.resetPassword);
export default router;
