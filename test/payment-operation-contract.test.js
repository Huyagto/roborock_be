import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { paymentOperations } from "../src/modules/payment/contract/payment.contract.js";
import paymentRouter from "../src/modules/payment/routes/payment.route.js";
import {
  reconciliationDataSchema,
  reconciliationRunsDataSchema,
  vnpayIpnResponseSchema,
  vnpayReturnDataSchema,
  zalopayCallbackResponseSchema,
  zalopayCreateDataSchema,
} from "../src/modules/payment/validation/payment.validation.js";

function flattenOperations(value, result = []) {
  if (!value || typeof value !== "object") return result;
  if (typeof value.operationId === "string") {
    result.push(value);
    return result;
  }
  Object.values(value).forEach((entry) => flattenOperations(entry, result));
  return result;
}

function listRouterOperations(router) {
  return router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((method) => ({
        method,
        path: layer.route.path,
      })),
    );
}

test("payment contracts preserve all ten URLs with stable operation IDs", () => {
  assert.deepEqual(
    flattenOperations(paymentOperations).map(
      ({ operationId, owner, audience, auth, method, path }) => ({
        operationId,
        owner,
        audience,
        auth,
        method,
        path,
      }),
    ),
    [
      {
        operationId: "payment.storefront.checkout.zalopay.create",
        owner: "payment",
        audience: "storefront",
        auth: "customer",
        method: "post",
        path: "/payment/checkout/zalopay/create",
      },
      {
        operationId: "payment.storefront.checkout.vnpay.create",
        owner: "payment",
        audience: "storefront",
        auth: "customer",
        method: "post",
        path: "/payment/checkout/vnpay/create",
      },
      {
        operationId: "payment.storefront.checkout.attempts.get",
        owner: "payment",
        audience: "storefront",
        auth: "customer",
        method: "get",
        path: "/payment/checkout/attempts/:id",
      },
      {
        operationId: "payment.storefront.zalopay.create",
        owner: "payment",
        audience: "storefront",
        auth: "authenticated",
        method: "post",
        path: "/payment/zalopay/create",
      },
      {
        operationId: "payment.storefront.vnpay.create",
        owner: "payment",
        audience: "storefront",
        auth: "authenticated",
        method: "post",
        path: "/payment/vnpay/create",
      },
      {
        operationId: "payment.storefront.vnpay.return",
        owner: "payment",
        audience: "storefront",
        auth: "public",
        method: "get",
        path: "/payment/vnpay/return",
      },
      {
        operationId: "payment.provider.zalopay.callback",
        owner: "payment",
        audience: "provider",
        auth: "public",
        method: "post",
        path: "/payment/zalopay/callback",
      },
      {
        operationId: "payment.provider.vnpay.ipn",
        owner: "payment",
        audience: "provider",
        auth: "public",
        method: "get",
        path: "/payment/vnpay/ipn",
      },
      {
        operationId: "payment.operations.reconcile",
        owner: "payment",
        audience: "operations",
        auth: "permissions:audit_log.read|workflow.approve",
        method: "post",
        path: "/payment/reconcile",
      },
      {
        operationId: "payment.operations.reconciliationRuns.list",
        owner: "payment",
        audience: "operations",
        auth: "permissions:audit_log.read|workflow.approve",
        method: "get",
        path: "/payment/reconciliation-runs",
      },
    ],
  );
});

test("every payment operation exposes manifest-compatible request and response schemas", () => {
  const operations = flattenOperations(paymentOperations);

  assert.equal(operations.length, 10);
  for (const operation of operations) {
    assert.equal(typeof operation.response?.status, "number");
    assert.match(operation.response?.envelope, /^(raw|success)$/);
    assert.ok(operation.response?.data?.meta()?.id);
    assert.doesNotThrow(() => z.toJSONSchema(operation.response.data));

    for (const schema of Object.values(operation.request || {})) {
      assert.ok(schema?.meta()?.id);
      assert.doesNotThrow(() => z.toJSONSchema(schema));
    }
  }
});

test("payment router registers only full contract paths", () => {
  const byRoute = ({ method, path }) => `${method} ${path}`;
  const contractRoutes = flattenOperations(paymentOperations)
    .map(({ method, path }) => ({ method, path }))
    .sort((left, right) => byRoute(left).localeCompare(byRoute(right)));
  const routerRoutes = listRouterOperations(paymentRouter)
    .sort((left, right) => byRoute(left).localeCompare(byRoute(right)));

  assert.deepEqual(routerRoutes, contractRoutes);
  assert.equal(
    routerRoutes.every(({ path }) => path.startsWith("/payment/")),
    true,
  );
});

test("payment wire schemas enforce core fields and tolerate provider extras", () => {
  const zaloCreate = zalopayCreateDataSchema.parse({
    orderUrl: "https://sandbox.zalopay.test/checkout",
    appTransId: "260729_ORDER-1",
    attemptId: 12,
    providerField: "kept",
  });
  const zaloCallback = zalopayCallbackResponseSchema.parse({
    return_code: 1,
    return_message: "success",
    providerTrace: "trace-1",
  });
  const vnpayIpn = vnpayIpnResponseSchema.parse({
    RspCode: "00",
    Message: "Confirm Success",
    legacyField: true,
  });
  const vnpayReturn = vnpayReturnDataSchema.parse({
    valid: true,
    responseCode: "00",
    transactionStatus: "00",
    futureProviderField: "kept",
  });
  const reconciliation = reconciliationDataSchema.parse({
    scanned: 3,
    expired: 0,
    reconciled: 2,
    providerErrors: 0,
    pending: 1,
    runId: 7,
    diagnostic: "kept",
  });
  const runs = reconciliationRunsDataSchema.parse([{
    id: 7,
    trigger: "MANUAL",
    status: "COMPLETED",
    scanned: 3,
  }]);

  assert.equal(zaloCreate.providerField, "kept");
  assert.equal(zaloCallback.providerTrace, "trace-1");
  assert.equal(vnpayIpn.legacyField, true);
  assert.equal(vnpayReturn.futureProviderField, "kept");
  assert.equal(reconciliation.diagnostic, "kept");
  assert.equal(runs[0].scanned, 3);
  assert.throws(
    () => zalopayCreateDataSchema.parse({ orderUrl: "missing identifiers" }),
    /appTransId|attemptId/,
  );
});
