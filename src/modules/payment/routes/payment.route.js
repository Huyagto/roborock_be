import express from "express";
import { authMiddleware, requireAnyPermission, validate } from "@/middleware/index.js";
import * as controller from "@/modules/payment/controller/payment.controller.js";
import * as validation from "@/modules/payment/validation/payment.validation.js";

const router = express.Router();

router.post("/zalopay/create", authMiddleware, validate(validation.zalopayCreateSchema), controller.createZaloPayOrder);
router.post("/zalopay/callback", controller.handleZaloPayCallback);
router.post("/vnpay/create", authMiddleware, validate(validation.vnpayCreateSchema), controller.createVnpayPayment);
router.get("/vnpay/ipn", controller.handleVnpayIpn);
router.get("/vnpay/return", controller.handleVnpayReturn);
router.post(
  "/reconcile",
  authMiddleware,
  requireAnyPermission("audit_log.read", "workflow.approve"),
  validate(validation.reconciliationSchema),
  controller.reconcilePayments,
);
router.get(
  "/reconciliation-runs",
  authMiddleware,
  requireAnyPermission("audit_log.read", "workflow.approve"),
  controller.listReconciliationRuns,
);

export default router;
