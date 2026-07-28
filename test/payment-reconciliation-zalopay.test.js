import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/payment/service/payment-reconciliation.service.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

test("ZaloPay reconciliation signs the query and processes a successful payment", async () => {
  const hmacCalls = [];
  const fetchCalls = [];
  const callbackCalls = [];
  const attemptUpdates = [];
  const runUpdates = [];
  const attempt = {
    id: 88,
    provider: "ZALOPAY",
    providerReference: "240101_ABC",
    amount: 5_990_000,
    createdAt: new Date("2026-07-29T00:00:00.000Z"),
    expiresAt: null,
  };
  const rawProviderResponse = {
    return_code: 1,
    amount: "5990000",
    zp_trans_id: "ZP-88",
  };

  const service = await loadModuleWithMocks(
    servicePath,
    {
      "@/config/env.js": {
        default: {
          ZALOPAY_APP_ID: "2553",
          ZALOPAY_KEY1: "key-one",
          ZALOPAY_ENDPOINT: "https://sandbox.zalopay.test/v2/create",
        },
      },
      "@/config/prisma.js": {
        default: {
          paymentAttempt: {
            findMany: async () => [attempt],
            update: async (input) => {
              attemptUpdates.push(input);
              return input;
            },
          },
          paymentReconciliationRun: {
            create: async () => ({ id: 12 }),
            update: async (input) => {
              runUpdates.push(input);
              return input;
            },
          },
        },
      },
      "@/modules/payment/utils/zalopay.util.js": {
        createHmacSha256: (data, key) => {
          hmacCalls.push({ data, key });
          return "signed-mac";
        },
      },
      "./vnpay.service.js": {
        queryVnpayPayment: async () => {
          throw new Error("VNPAY must not be queried for a ZaloPay attempt");
        },
      },
      "../utils/vnpay.util.js": {
        formatVnpayDate: () => "20260729000000",
      },
      "./payment.shared.js": {
        TERMINAL_ATTEMPT_STATUSES: new Set(),
      },
      "./payment-attempt.service.js": {
        processVerifiedCallback: async (input) => {
          callbackCalls.push(input);
        },
      },
    },
    {
      fetch: async (...args) => {
        fetchCalls.push(args);
        return {
          ok: true,
          json: async () => rawProviderResponse,
        };
      },
    },
  );

  const result = await service.reconcilePendingAttempts({
    limit: 10,
    trigger: "MANUAL",
  });

  assert.deepEqual(
    attemptUpdates,
    [],
    attemptUpdates[0]?.data?.failureMessage,
  );
  assert.deepEqual(toPlain(result), {
    scanned: 1,
    expired: 0,
    reconciled: 1,
    providerErrors: 0,
    pending: 0,
    runId: 12,
  });
  assert.deepEqual(hmacCalls, [{
    data: "2553|240101_ABC|key-one",
    key: "key-one",
  }]);
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0][0], "https://sandbox.zalopay.test/v2/query");
  assert.deepEqual(JSON.parse(fetchCalls[0][1].body), {
    app_id: 2553,
    app_trans_id: "240101_ABC",
    mac: "signed-mac",
  });
  assert.deepEqual(toPlain(callbackCalls), [{
    provider: "ZALOPAY",
    eventKey: "RECON-88-ZP-88",
    providerReference: "240101_ABC",
    providerTransaction: "ZP-88",
    amount: 5_990_000,
    succeeded: true,
    payload: rawProviderResponse,
  }]);
  assert.equal(runUpdates[0].data.status, "COMPLETED");
  assert.equal(runUpdates[0].data.reconciled, 1);
});
