import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/payment/service/payment.service.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadPaymentService(prisma) {
  return loadModuleWithMocks(servicePath, {
    "@/config/env.js": { default: {} },
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      BACKOFFICE_ROLE_VALUES: ["SYSTEM_ADMIN"],
      ROLES: {
        CUSTOMER: "CUSTOMER",
      },
    },
    "@/modules/payment/utils/zalopay.util.js": {
      createHmacSha256: () => "mac",
      formatTransactionDate: () => "260728",
      sanitizeOrderId: (value) => String(value),
      safelyCompareMac: (left, right) => left === right,
    },
    "./vnpay.service.js": {
      queryVnpayPayment: async () => null,
    },
    "../utils/vnpay.util.js": {
      formatVnpayDate: () => "20260728120000",
    },
  });
}

test("customers can authorize payment only for their own payable order and exact total", async () => {
  let query;
  const service = await loadPaymentService({
    order: {
      findFirst: async (input) => {
        query = input;
        return {
          id: 51,
          code: "ORD-51",
          customerId: 7,
          totalAmount: 1_250_000,
          status: "PENDING_CONFIRMATION",
          payments: [{ status: "PENDING" }],
        };
      },
    },
  });

  const payment = await service.authorizeOrderPayment(
    { id: 7, role: "CUSTOMER" },
    { orderId: "ORD-51", amount: 1_250_000, description: "Checkout" },
  );

  assert.deepEqual(toPlain(query.where), {
    OR: [{ code: "ORD-51" }],
  });
  assert.deepEqual(toPlain(payment), {
    orderId: "ORD-51",
    orderReferenceId: 51,
    amount: 1_250_000,
    purpose: "SALE",
    description: "Checkout",
  });
});

test("payment attempts reuse an idempotency key only for the same provider, order, and amount", async () => {
  const service = await loadPaymentService({
    paymentAttempt: {
      findUnique: async () => ({
        id: 19,
        idempotencyKey: "retry-1",
        provider: "ZALOPAY",
        orderId: 51,
        amount: 1_250_000,
      }),
    },
  });

  const result = await service.beginPaymentAttempt({
    provider: "ZALOPAY",
    orderReferenceId: 51,
    amount: 1_250_000,
    description: "Checkout",
    idempotencyKey: "retry-1",
  });

  assert.equal(result.reused, true);
  assert.equal(result.attempt.id, 19);
});
