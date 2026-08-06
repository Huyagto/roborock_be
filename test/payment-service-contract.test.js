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

async function loadPaymentService(prisma, dependencies = {}) {
  return loadModuleWithMocks(servicePath, {
    "@/config/env.js": { default: {} },
    "@/config/prisma.js": { default: prisma },
    "@/modules/orders/service/orders-storefront-checkout.service.js": {
      prepareOrder: dependencies.prepareOrder || (async () => ({})),
    },
    "@/modules/orders/repository/orders-storefront.repository.js": {
      createStorefrontOrderRecord:
        dependencies.createStorefrontOrderRecord || (async () => ({})),
    },
    "@/modules/orders/ports/orders-checkout.ports.js": {
      ordersCheckoutPorts: {
        notifyStaffAboutCreatedOrder:
          dependencies.notifyStaffAboutCreatedOrder || (async () => undefined),
      },
    },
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
test("checkout payment authorization computes the payable amount on the server", async () => {
  const checkout = {
    paymentMethod: "COD",
    codDepositProvider: "VNPAY",
    shipping: { name: "Customer" },
    items: [{ productId: 3, quantity: 1 }],
  };
  const preparedOrder = {
    branchId: 4,
    customerId: 7,
    paymentMethod: "COD",
    codDepositProvider: "VNPAY",
    depositAmount: 200_000,
    codAmountDue: 1_145_000,
    totalAmount: 1_345_000,
    items: [{ productId: 3, quantity: 1, price: 1_200_000 }],
  };
  const service = await loadPaymentService(
    {},
    {
      prepareOrder: async (customerId, payload) => {
        assert.equal(customerId, 7);
        assert.equal(payload, checkout);
        return preparedOrder;
      },
    },
  );

  const result = await service.authorizeCheckoutPayment(
    { id: 7, role: "CUSTOMER" },
    checkout,
    "VNPAY",
    "Deposit",
  );

  assert.deepEqual(toPlain(result), {
    customerId: 7,
    checkoutPayload: preparedOrder,
    amount: 200_000,
    purpose: "COD_DEPOSIT",
    description: "Deposit",
  });
});

test("starting checkout payment creates only an intent without Order or Payment", async () => {
  let createInput;
  const checkoutPayload = {
    customerId: 7,
    branchId: 4,
    paymentMethod: "VNPAY",
    totalAmount: 1_345_000,
    items: [{ productId: 3, quantity: 1, price: 1_200_000 }],
  };
  const service = await loadPaymentService({
    paymentAttempt: {
      findUnique: async () => null,
      create: async (input) => {
        createInput = input;
        return { id: 21, ...input.data };
      },
    },
  });

  const result = await service.beginCheckoutPaymentAttempt({
    provider: "VNPAY",
    customerId: 7,
    checkoutPayload,
    amount: 1_345_000,
    description: "Checkout",
    idempotencyKey: "checkout-1",
  });

  assert.equal(result.reused, false);
  assert.equal(result.attempt.id, 21);
  assert.equal(createInput.data.customerId, 7);
  assert.equal(createInput.data.checkoutPayload, checkoutPayload);
  assert.equal(
    Object.prototype.hasOwnProperty.call(createInput.data, "orderId"),
    false,
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(createInput.data, "paymentId"),
    false,
  );
});

test("failed checkout callback does not create an order, notify staff, or clear cart", async () => {
  let createOrderCalls = 0;
  let notificationCalls = 0;
  let cartClearCalls = 0;
  const callbackUpdates = [];
  const attempt = {
    id: 31,
    customerId: 7,
    orderId: null,
    paymentId: null,
    provider: "VNPAY",
    purpose: "SALE",
    amount: 1_345_000,
    status: "PENDING",
    checkoutPayload: {
      customerId: 7,
      branchId: 4,
      paymentMethod: "VNPAY",
    },
    payment: null,
    order: null,
  };
  const tx = {
    paymentAttempt: {
      findFirst: async () => attempt,
      updateMany: async () => ({ count: 1 }),
      findUnique: async () => ({ ...attempt, status: "FAILED" }),
    },
    paymentCallbackEvent: {
      upsert: async () => ({
        id: 41,
        attemptId: attempt.id,
        processed: false,
      }),
      update: async (input) => {
        callbackUpdates.push(input);
        return input;
      },
    },
    cart: {
      findMany: async () => [],
    },
    cartItem: {
      deleteMany: async () => {
        cartClearCalls += 1;
      },
    },
  };
  const service = await loadPaymentService(
    {
      $transaction: async (callback) => callback(tx),
    },
    {
      createStorefrontOrderRecord: async () => {
        createOrderCalls += 1;
      },
      notifyStaffAboutCreatedOrder: async () => {
        notificationCalls += 1;
      },
    },
  );

  const result = await service.processVerifiedCallback({
    provider: "VNPAY",
    eventKey: "FAILED-31",
    providerReference: "CHECKOUT-31",
    providerTransaction: "0",
    amount: 1_345_000,
    succeeded: false,
    payload: { vnp_ResponseCode: "24" },
  });

  assert.equal(result.orderId, null);
  assert.equal(result.attempt.status, "FAILED");
  assert.equal(createOrderCalls, 0);
  assert.equal(notificationCalls, 0);
  assert.equal(cartClearCalls, 0);
  assert.equal(callbackUpdates.at(-1).data.result, "FAILED");
});

test("successful checkout callback atomically creates the order and clears the cart", async () => {
  const calls = [];
  const attempt = {
    id: 32,
    customerId: 7,
    orderId: null,
    paymentId: null,
    provider: "VNPAY",
    purpose: "SALE",
    amount: 1_345_000,
    status: "PENDING",
    checkoutPayload: {
      customerId: 7,
      branchId: 4,
      paymentMethod: "VNPAY",
      depositStatus: "NOT_REQUIRED",
      items: [{ productId: 3, quantity: 1, price: 1_200_000 }],
    },
    payment: null,
    order: null,
  };
  const tx = {
    paymentAttempt: {
      findFirst: async () => attempt,
      updateMany: async (input) => {
        calls.push(["attempt.claim", input]);
        return { count: 1 };
      },
      update: async (input) => {
        calls.push(["attempt.link", input]);
        return input;
      },
      findUnique: async () => ({
        ...attempt,
        status: "SUCCEEDED",
        orderId: 55,
        paymentId: 70,
      }),
    },
    paymentCallbackEvent: {
      upsert: async () => ({
        id: 42,
        attemptId: attempt.id,
        processed: false,
      }),
      update: async (input) => {
        calls.push(["callback.complete", input]);
        return input;
      },
    },
    payment: {
      create: async (input) => {
        calls.push(["payment.create", input]);
        return { id: 70, ...input.data };
      },
    },
    cart: {
      findMany: async () => [{ id: 9 }],
    },
    cartItem: {
      deleteMany: async (input) => {
        calls.push(["cart.clear", input]);
        return { count: 1 };
      },
    },
  };
  const service = await loadPaymentService(
    {
      $transaction: async (callback) => callback(tx),
    },
    {
      createStorefrontOrderRecord: async (_tx, payload, options) => {
        calls.push(["order.create", { payload, options }]);
        return {
          id: 55,
          branchId: 4,
          totalAmount: 1_345_000,
          customer: { id: 7 },
          branch: { id: 4 },
        };
      },
      notifyStaffAboutCreatedOrder: async ({ db, order }) => {
        assert.equal(db, tx);
        calls.push(["staff.notify", order.id]);
      },
    },
  );

  const result = await service.processVerifiedCallback({
    provider: "VNPAY",
    eventKey: "SUCCESS-32",
    providerReference: "CHECKOUT-32",
    providerTransaction: "VNP-700",
    amount: 1_345_000,
    succeeded: true,
    payload: { vnp_ResponseCode: "00" },
  });

  assert.equal(result.orderId, 55);
  assert.equal(result.paymentId, 70);
  assert.equal(result.attempt.status, "SUCCEEDED");
  assert.equal(
    calls.filter(([name]) => name === "order.create").length,
    1,
  );
  assert.deepEqual(
    toPlain(calls.find(([name]) => name === "payment.create")[1].data),
    toPlain({
      orderId: 55,
      method: "VNPAY",
      purpose: "SALE",
      amount: 1_345_000,
      status: "SUCCEEDED",
      transactionCode: "VNP-700",
      paidAt:
        calls.find(([name]) => name === "payment.create")[1].data.paidAt,
    }),
  );
  assert.deepEqual(
    toPlain(calls.find(([name]) => name === "attempt.link")[1].data),
    { orderId: 55, paymentId: 70 },
  );
  assert.deepEqual(
    toPlain(calls.find(([name]) => name === "cart.clear")[1]),
    { where: { cartId: { in: [9] } } },
  );
  assert.equal(
    calls.findIndex(([name]) => name === "staff.notify")
      > calls.findIndex(([name]) => name === "payment.create"),
    true,
  );
});
