import express from "express";
import * as controller from "@/modules/Auth/controller/auth.controller.js";
import * as validation from "@/modules/Auth/validation/auth.validation.js";
import { authMiddleware, validate } from "@/middleware/index.js";

const router = express.Router();

// Register
router.post('/register', validate(validation.registerSchema), controller.register);

router.post('/login', validate(validation.loginSchema), controller.login);

// Login theo nhóm
router.post('/login/customer', validate(validation.loginSchema), controller.loginCustomer);
router.post('/login/staff',    validate(validation.loginSchema), controller.loginStaff);
router.post('/login/admin',    validate(validation.loginSchema), controller.loginAdmin);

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
router.post("/google", validate(validation.googleLoginSchema), controller.googleLogin);
router.post('/forgot-password', validate(validation.forgotPasswordSchema), controller.forgotPassword);
router.post('/reset-password', validate(validation.resetPasswordSchema), controller.resetPassword);
export default router;
