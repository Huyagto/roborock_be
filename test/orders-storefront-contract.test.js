import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ordersStorefrontOperations } from "../src/modules/orders/contract/orders-storefront.contract.js";
import ordersRouter from "../src/modules/orders/routes/orders-storefront.route.js";
import {
  ordersStorefrontCreateBodySchema,
  ordersStorefrontCreateDataSchema,
  ordersStorefrontDetailDataSchema,
  ordersStorefrontListDataSchema,
} from "../src/modules/orders/validation/orders-storefront.validation.js";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const ordersServicePath = path.join(
  directory,
  "../src/modules/orders/service/orders-storefront.service.js",
);
const ordersRepositoryPath = path.join(
  directory,
  "../src/modules/orders/repository/orders-storefront.repository.js",
);
const ordersCheckoutServicePath = path.join(
  directory,
  "../src/modules/orders/service/orders-storefront-checkout.service.js",
);
const ordersControllerPath = path.join(
  directory,
  "../src/modules/orders/controller/orders-storefront.controller.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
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

test("orders storefront contracts preserve checkout and query URLs with stable IDs", () => {
  assert.deepEqual(
    Object.values(ordersStorefrontOperations).map(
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
        operationId: "orders.storefront.create",
        owner: "orders",
        audience: "storefront",
        auth: "customer",
        method: "post",
        path: "/client/orders",
      },
      {
        operationId: "orders.storefront.list",
        owner: "orders",
        audience: "storefront",
        auth: "customer",
        method: "get",
        path: "/client/orders",
      },
      {
        operationId: "orders.storefront.listMine",
        owner: "orders",
        audience: "storefront",
        auth: "customer",
        method: "get",
        path: "/client/orders/me",
      },
      {
        operationId: "orders.storefront.getById",
        owner: "orders",
        audience: "storefront",
        auth: "customer",
        method: "get",
        path: "/client/orders/:id",
      },
    ],
  );
});

test("orders router owns checkout and query routes", () => {
  assert.deepEqual(listRouterOperations(ordersRouter), [
    { method: "post", path: "/client/orders" },
    { method: "get", path: "/client/orders" },
    { method: "get", path: "/client/orders/me" },
    { method: "get", path: "/client/orders/:id" },
  ]);
});

test("orders service preserves customer filters and money normalization", async () => {
  const repositoryCalls = [];
  const service = await loadModuleWithMocks(ordersServicePath, {
    "@/modules/orders/repository/orders-storefront.repository.js": {
      findCustomerOrderById: async () => null,
      listCustomerOrders: async (query) => {
        repositoryCalls.push(query);
        return {
          items: [{
            id: 17,
            totalAmount: "1450000",
            shippingFee: "30000",
            items: [{ id: 2, price: "1420000" }],
          }],
          total: 1,
        };
      },
    },
    "@/shared/utils/date.js": {
      parseOptionalDate: (value, options) =>
        value ? `${value}:${options?.endOfDay ? "end" : "start"}` : null,
    },
  });

  const result = await service.listOrders(8, {
    page: 2,
    limit: 10,
    status: "shipping",
    search: "  RBV-17  ",
    dateFrom: "2026-07-01",
    dateTo: "2026-07-29",
  });

  assert.deepEqual(toPlain(repositoryCalls), [{
    customerId: 8,
    status: ["READY_TO_SHIP", "SHIPPING"],
    search: "RBV-17",
    dateFrom: "2026-07-01:start",
    dateTo: "2026-07-29:end",
    skip: 10,
    take: 10,
  }]);
  assert.deepEqual(toPlain(result), {
    items: [{
      id: 17,
      totalAmount: 1450000,
      shippingFee: 30000,
      depositAmount: 0,
      codAmountDue: 0,
      items: [{ id: 2, price: 1420000 }],
    }],
    total: 1,
  });
});

test("orders repository scopes both list and detail to the authenticated customer", async () => {
  const calls = [];
  const repository = await loadModuleWithMocks(ordersRepositoryPath, {
    "@/config/prisma.js": {
      default: {
        order: {
          findMany: async (query) => {
            calls.push({ type: "findMany", query });
            return [];
          },
          count: async (query) => {
            calls.push({ type: "count", query });
            return 0;
          },
          findFirst: async (query) => {
            calls.push({ type: "findFirst", query });
            return null;
          },
        },
      },
    },
  });

  await repository.listCustomerOrders({
    customerId: 8,
    status: ["READY_TO_SHIP", "SHIPPING"],
    search: "RBV",
    skip: 10,
    take: 10,
  });
  await repository.findCustomerOrderById({
    customerId: 8,
    orderId: 17,
  });

  assert.deepEqual(toPlain(calls[0].query.where), {
    customerId: 8,
    status: { in: ["READY_TO_SHIP", "SHIPPING"] },
    OR: [
      { code: { contains: "RBV", mode: "insensitive" } },
      {
        shippingAddress: {
          contains: "RBV",
          mode: "insensitive",
        },
      },
      { note: { contains: "RBV", mode: "insensitive" } },
    ],
  });
  assert.equal(calls[0].query.skip, 10);
  assert.equal(calls[0].query.take, 10);
  assert.deepEqual(
    toPlain(calls[1].query.where),
    toPlain(calls[0].query.where),
  );
  assert.deepEqual(toPlain(calls[2].query.where), {
    id: 17,
    customerId: 8,
  });
});

test("orders checkout derives totals through ports before repository persistence", async () => {
  const repositoryCalls = [];
  const portCalls = [];
  const checkoutService = await loadModuleWithMocks(
    ordersCheckoutServicePath,
    {
      "@/modules/orders/repository/orders-storefront.repository.js": {
        findAvailableProducts: async (productIds) => {
          repositoryCalls.push(["findProducts", productIds]);
          return [{
            id: 3,
            name: "Robot",
            sku: "RR-3",
            priceOnline: "1200000",
            weight: 800,
          }];
        },
        createStorefrontOrder: async (input, { afterCreate }) => {
          repositoryCalls.push(["create", input]);
          const order = {
            id: 51,
            code: "RBV-20260728-ABC123",
            branchId: 4,
            status: "PENDING_CONFIRMATION",
            paymentMethod: "COD",
            totalAmount: "1345000",
            shippingFee: "25000",
            items: [{ id: 1, price: "1200000", quantity: 1 }],
            payments: [{
              id: 1,
              amount: "1345000",
              method: "COD",
              status: "PENDING",
            }],
          };
          await afterCreate({ db: { transaction: true }, order });
          return order;
        },
      },
      "@/modules/orders/domain/cod-deposit.policy.js": {
        calculateCodDeposit: () => ({ depositAmount: 200000, codAmountDue: 1145000 }),
      },
      "@/modules/orders/ports/orders-checkout.ports.js": {
        ordersCheckoutPorts: {
          routeOrderToBranch: async (input) => {
            portCalls.push(["route", {
              items: input.items,
              shipping: input.shipping,
            }]);
            return { id: 4, email: "branch@example.test" };
          },
          quoteOrderShipping: async (input) => {
            portCalls.push(["shipping", {
              branch: input.branch,
              items: input.items,
              shipping: input.shipping,
              subtotal: input.subtotal,
              productWeight: input.productsById.get(3).weight,
            }]);
            return 25_000;
          },
          notifyStaffAboutCreatedOrder: async (input) => {
            portCalls.push(["notify", input]);
          },
        },
      },
    },
  );

  const order = await checkoutService.createOrder(7, {
    items: [{ productId: 3, quantity: 1 }],
    shipping: {
      name: "Customer",
      phone: "0900000000",
      email: "customer@example.test",
      address: "1 Nguyen Hue",
      districtId: 1,
      wardCode: "0101",
    },
    paymentMethod: "COD",
    codDepositProvider: "VNPAY",
  });

  assert.deepEqual(toPlain(repositoryCalls), [
    ["findProducts", [3]],
    ["create", {
      branchId: 4,
      customerId: 7,
      items: [{ productId: 3, quantity: 1, price: 1200000, warrantyMonthsAtPurchase: 24 }],
      note: null,
      paymentMethod: "COD",
      codDepositProvider: "VNPAY",
      depositAmount: 200000,
      codAmountDue: 1145000,
      shippingAddress:
        "Customer | 0900000000 | customer@example.test | 1 Nguyen Hue",
      shippingFee: 25000,
      totalAmount: 1345000,
    }],
  ]);
  assert.deepEqual(toPlain(portCalls), [
    ["route", {
      items: [{ productId: 3, quantity: 1, price: 1200000 }],
      shipping: {
        name: "Customer",
        phone: "0900000000",
        email: "customer@example.test",
        address: "1 Nguyen Hue",
        districtId: 1,
        wardCode: "0101",
      },
    }],
    ["shipping", {
      branch: { id: 4, email: "branch@example.test" },
      items: [{ productId: 3, quantity: 1, price: 1200000 }],
      shipping: {
        name: "Customer",
        phone: "0900000000",
        email: "customer@example.test",
        address: "1 Nguyen Hue",
        districtId: 1,
        wardCode: "0101",
      },
      subtotal: 1200000,
      productWeight: 800,
    }],
    ["notify", {
      db: { transaction: true },
      order: {
        id: 51,
        code: "RBV-20260728-ABC123",
        branchId: 4,
        status: "PENDING_CONFIRMATION",
        paymentMethod: "COD",
        totalAmount: "1345000",
        shippingFee: "25000",
        items: [{ id: 1, price: "1200000", quantity: 1 }],
        payments: [{
          id: 1,
          amount: "1345000",
          method: "COD",
          status: "PENDING",
        }],
      },
    }],
  ]);
  assert.equal(order.totalAmount, 1345000);
  assert.equal(order.shippingFee, 25000);
  assert.equal(order.items[0].price, 1200000);
  assert.equal(order.payments[0].amount, 1345000);
});

test("orders repository creates pending COD order, history, and callback atomically", async () => {
  const calls = [];
  const transactionOptions = [];
  const tx = {
    order: {
      create: async (query) => {
        calls.push(["order.create", query]);
        return { id: 51, createdAt: "2026-07-28T00:00:00.000Z" };
      },
      update: async (query) => {
        calls.push(["order.update", query]);
        return {
          id: 51,
          branchId: 4,
          totalAmount: "1225000",
          shippingFee: "25000",
          items: [],
          payments: [],
        };
      },
    },
    orderStatusHistory: {
      create: async (query) => calls.push(["history.create", query]),
    },
  };
  const repository = await loadModuleWithMocks(ordersRepositoryPath, {
    "@/config/prisma.js": {
      default: {
        $transaction: async (callback, options) => {
          transactionOptions.push(options);
          return callback(tx);
        },
        product: {
          findMany: async (query) => {
            calls.push(["product.findMany", query]);
            return [];
          },
        },
      },
    },
  });

  await repository.findAvailableProducts([3]);
  await repository.createStorefrontOrder(
    {
      branchId: 4,
      customerId: 7,
      items: [{ productId: 3, quantity: 1, price: 1200000 }],
      note: null,
      paymentMethod: "COD",
      shippingAddress: "Customer | 0900000000 | 1 Nguyen Hue",
      shippingFee: 25000,
      totalAmount: 1225000,
      codDepositProvider: "VNPAY",
      depositAmount: 200000,
      codAmountDue: 1025000,
    },
    {
      afterCreate: async ({ db, order }) => {
        assert.equal(db, tx);
        calls.push(["afterCreate", order]);
      },
    },
  );

  assert.deepEqual(toPlain(calls[0][1].where), {
    id: { in: [3] },
    status: "ACTIVE",
    displayStatus: "ACTIVE",
    deletedAt: null,
  });
  assert.match(calls[1][1].data.code, /^TMP-7-/);
  assert.deepEqual(toPlain(calls[1][1].data.payments), {
    create: {
      method: "VNPAY",
      purpose: "COD_DEPOSIT",
      amount: 200000,
      status: "PENDING",
    },
  });
  assert.match(
    calls[2][1].data.code,
    /^RBV-20260728-[A-Z0-9]{6}$/,
  );
  assert.deepEqual(toPlain(calls[3]), [
    "history.create",
    {
      data: {
        orderId: 51,
        oldStatus: null,
        newStatus: "AWAITING_DEPOSIT",
        changedBy: 7,
      },
    },
  ]);
  assert.equal(calls[4][0], "afterCreate");
  assert.deepEqual(toPlain(transactionOptions), [{
    timeout: 15000,
    maxWait: 10000,
  }]);
});

test("orders controller preserves the customer response contract", async () => {
  const serviceCalls = [];
  const responses = [];
  const controller = await loadModuleWithMocks(ordersControllerPath, {
    "@/modules/orders/service/orders-storefront.service.js": {
      getOrderById: async (...args) => {
        serviceCalls.push(["get", ...args]);
        return { id: 17 };
      },
      listOrders: async (...args) => {
        serviceCalls.push(["list", ...args]);
        return { items: [], total: 0 };
      },
    },
    "@/modules/orders/service/orders-storefront-checkout.service.js": {
      createOrder: async (...args) => {
        serviceCalls.push(["create", ...args]);
        return { id: 51 };
      },
    },
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responses.push({ status, message, data });
        return data;
      },
    },
  });

  await controller.createOrder(
    {
      user: { id: 8 },
      validated: {
        paymentMethod: "COD",
        codDepositProvider: "VNPAY",
        shipping: { name: "Customer" },
        items: [{ productId: 3, quantity: 1 }],
      },
    },
    {},
    () => undefined,
  );
  await controller.listMine(
    { user: { id: 8 }, validated: { page: 1, limit: 3 } },
    {},
    () => undefined,
  );
  await controller.getOrderById(
    { user: { id: 8 }, validated: { id: 17 } },
    {},
    () => undefined,
  );

  assert.deepEqual(toPlain(serviceCalls), [
    ["create", 8, {
      paymentMethod: "COD",
      codDepositProvider: "VNPAY",
      shipping: { name: "Customer" },
      items: [{ productId: 3, quantity: 1 }],
    }],
    ["list", 8, { page: 1, limit: 3 }],
    ["get", 8, 17],
  ]);
  assert.deepEqual(toPlain(responses), [
    {
      status: 201,
      message: "Online order created successfully",
      data: { id: 51 },
    },
    {
      status: 200,
      message: "Online orders retrieved successfully",
      data: { items: [], total: 0 },
    },
    {
      status: 200,
      message: "Online order retrieved successfully",
      data: { id: 17 },
    },
  ]);
});

test("orders response schemas characterize list and detail payloads", () => {
  const summary = {
    id: 17,
    code: "RBV-20260729-ABC123",
    status: "SHIPPING",
    paymentMethod: "VNPAY",
    totalAmount: 1450000,
    shippingFee: 30000,
    shippingAddress: "Customer | 0900000000 | customer@example.test | HCM",
    createdAt: "2026-07-29T00:00:00.000Z",
    branch: { id: 4, name: "HCM" },
    items: [{
      id: 2,
      quantity: 1,
      price: 1420000,
      product: {
        id: 3,
        name: "Roborock",
        sku: "RR-3",
        thumbnail: null,
        images: [{ imageUrl: "https://example.test/robot.png" }],
      },
    }],
  };

  assert.equal(
    ordersStorefrontListDataSchema.parse({
      items: [summary],
      total: 1,
    }).total,
    1,
  );
  assert.equal(
    ordersStorefrontDetailDataSchema.parse({
      ...summary,
      shippingProvider: "MOCK_GHN",
      shippingOrderCode: "GHN-MOCK-17",
      trackingUrl: "/orders/17",
      payments: [{
        id: 5,
        method: "VNPAY",
        amount: 1450000,
        status: "SUCCEEDED",
      }],
    }).id,
    17,
  );

  assert.equal(
    ordersStorefrontCreateBodySchema.parse({
      paymentMethod: "COD",
      codDepositProvider: "VNPAY",
      shipping: {
        name: "Customer",
        phone: "0900000000",
        address: "1 Nguyen Hue",
      },
      items: [{ productId: "3", quantity: "1" }],
    }).items[0].productId,
    3,
  );
  assert.equal(
    ordersStorefrontCreateDataSchema.parse({
      ...summary,
      branchId: 4,
      status: "PENDING_CONFIRMATION",
      note: null,
      customer: {
        id: 8,
        fullName: "Customer",
        email: "customer@example.test",
      },
      payments: [{
        id: 5,
        method: "COD",
        amount: 1450000,
        status: "PENDING",
      }],
    }).id,
    17,
  );
});
