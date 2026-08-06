import { defineOperation } from "@/shared/contracts/operation.js";
import {
  checkoutAttemptDataSchema,
  checkoutAttemptParamsSchema,
  checkoutPaymentCreateSchema,
  reconciliationDataSchema,
  reconciliationRunsDataSchema,
  reconciliationRunsQuerySchema,
  reconciliationSchema,
  vnpayCallbackQuerySchema,
  vnpayCreateDataSchema,
  vnpayCreateSchema,
  vnpayIpnResponseSchema,
  vnpayReturnDataSchema,
  zalopayCallbackBodySchema,
  zalopayCallbackResponseSchema,
  zalopayCreateDataSchema,
  zalopayCreateSchema,
} from "@/modules/payment/validation/payment.validation.js";

const source = "src/modules/payment/contract/payment.contract.js";

function successResponse(data) {
  return {
    status: 200,
    envelope: "success",
    data,
  };
}

function rawResponse(data) {
  return {
    status: 200,
    envelope: "raw",
    data,
  };
}

const paymentOperations = Object.freeze({
  storefront: Object.freeze({
    checkout: Object.freeze({
      zalopay: Object.freeze({
        create: defineOperation({
          operationId: "payment.storefront.checkout.zalopay.create",
          owner: "payment",
          audience: "storefront",
          auth: "customer",
          method: "post",
          path: "/payment/checkout/zalopay/create",
          request: { body: checkoutPaymentCreateSchema },
          response: successResponse(zalopayCreateDataSchema),
          source,
        }),
      }),
      vnpay: Object.freeze({
        create: defineOperation({
          operationId: "payment.storefront.checkout.vnpay.create",
          owner: "payment",
          audience: "storefront",
          auth: "customer",
          method: "post",
          path: "/payment/checkout/vnpay/create",
          request: { body: checkoutPaymentCreateSchema },
          response: successResponse(vnpayCreateDataSchema),
          source,
        }),
      }),
      attempts: Object.freeze({
        get: defineOperation({
          operationId: "payment.storefront.checkout.attempts.get",
          owner: "payment",
          audience: "storefront",
          auth: "customer",
          method: "get",
          path: "/payment/checkout/attempts/:id",
          request: { params: checkoutAttemptParamsSchema },
          response: successResponse(checkoutAttemptDataSchema),
          source,
        }),
      }),
    }),
    zalopay: Object.freeze({
      create: defineOperation({
        operationId: "payment.storefront.zalopay.create",
        owner: "payment",
        audience: "storefront",
        auth: "authenticated",
        method: "post",
        path: "/payment/zalopay/create",
        request: { body: zalopayCreateSchema },
        response: successResponse(zalopayCreateDataSchema),
        source,
      }),
    }),
    vnpay: Object.freeze({
      create: defineOperation({
        operationId: "payment.storefront.vnpay.create",
        owner: "payment",
        audience: "storefront",
        auth: "authenticated",
        method: "post",
        path: "/payment/vnpay/create",
        request: { body: vnpayCreateSchema },
        response: successResponse(vnpayCreateDataSchema),
        source,
      }),
      return: defineOperation({
        operationId: "payment.storefront.vnpay.return",
        owner: "payment",
        audience: "storefront",
        auth: "public",
        method: "get",
        path: "/payment/vnpay/return",
        request: { query: vnpayCallbackQuerySchema },
        response: successResponse(vnpayReturnDataSchema),
        source,
      }),
    }),
  }),
  provider: Object.freeze({
    zalopay: Object.freeze({
      callback: defineOperation({
        operationId: "payment.provider.zalopay.callback",
        owner: "payment",
        audience: "provider",
        auth: "public",
        method: "post",
        path: "/payment/zalopay/callback",
        request: { body: zalopayCallbackBodySchema },
        response: rawResponse(zalopayCallbackResponseSchema),
        source,
      }),
    }),
    vnpay: Object.freeze({
      ipn: defineOperation({
        operationId: "payment.provider.vnpay.ipn",
        owner: "payment",
        audience: "provider",
        auth: "public",
        method: "get",
        path: "/payment/vnpay/ipn",
        request: { query: vnpayCallbackQuerySchema },
        response: rawResponse(vnpayIpnResponseSchema),
        source,
      }),
    }),
  }),
  operations: Object.freeze({
    reconcile: defineOperation({
      operationId: "payment.operations.reconcile",
      owner: "payment",
      audience: "operations",
      auth: "permissions:audit_log.read|workflow.approve",
      method: "post",
      path: "/payment/reconcile",
      request: { body: reconciliationSchema },
      response: successResponse(reconciliationDataSchema),
      source,
    }),
    reconciliationRuns: Object.freeze({
      list: defineOperation({
        operationId: "payment.operations.reconciliationRuns.list",
        owner: "payment",
        audience: "operations",
        auth: "permissions:audit_log.read|workflow.approve",
        method: "get",
        path: "/payment/reconciliation-runs",
        request: { query: reconciliationRunsQuerySchema },
        response: successResponse(reconciliationRunsDataSchema),
        source,
      }),
    }),
  }),
});

export { paymentOperations };