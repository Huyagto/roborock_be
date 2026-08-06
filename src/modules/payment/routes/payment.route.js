import express from "express";
import {
  authMiddleware,
  requireAnyPermission,
  validate,
} from "@/middleware/index.js";
import * as controller from "@/modules/payment/controller/payment.controller.js";
import { paymentOperations } from "@/modules/payment/contract/payment.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();

registerOperationRoute(
  router,
  paymentOperations.storefront.checkout.zalopay.create,
  authMiddleware,
  validate(paymentOperations.storefront.checkout.zalopay.create.request.body),
  controller.createCheckoutZaloPay,
);
registerOperationRoute(
  router,
  paymentOperations.storefront.checkout.vnpay.create,
  authMiddleware,
  validate(paymentOperations.storefront.checkout.vnpay.create.request.body),
  controller.createCheckoutVnpay,
);
registerOperationRoute(
  router,
  paymentOperations.storefront.checkout.attempts.get,
  authMiddleware,
  validate(
    paymentOperations.storefront.checkout.attempts.get.request.params,
    "params",
  ),
  controller.getCheckoutPaymentAttempt,
);
registerOperationRoute(
  router,
  paymentOperations.storefront.zalopay.create,
  authMiddleware,
  validate(paymentOperations.storefront.zalopay.create.request.body),
  controller.createZaloPayOrder,
);
registerOperationRoute(
  router,
  paymentOperations.provider.zalopay.callback,
  controller.handleZaloPayCallback,
);
registerOperationRoute(
  router,
  paymentOperations.storefront.vnpay.create,
  authMiddleware,
  validate(paymentOperations.storefront.vnpay.create.request.body),
  controller.createVnpayPayment,
);
registerOperationRoute(
  router,
  paymentOperations.provider.vnpay.ipn,
  controller.handleVnpayIpn,
);
registerOperationRoute(
  router,
  paymentOperations.storefront.vnpay.return,
  controller.handleVnpayReturn,
);
registerOperationRoute(
  router,
  paymentOperations.operations.reconcile,
  authMiddleware,
  requireAnyPermission("audit_log.read", "workflow.approve"),
  validate(paymentOperations.operations.reconcile.request.body),
  controller.reconcilePayments,
);
registerOperationRoute(
  router,
  paymentOperations.operations.reconciliationRuns.list,
  authMiddleware,
  requireAnyPermission("audit_log.read", "workflow.approve"),
  controller.listReconciliationRuns,
);

export default router;