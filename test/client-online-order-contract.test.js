import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/client/service/client-online-order.service.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadOnlineOrderService({
  prisma,
  resolveNearestBranchForOrder,
  notifyServiceStaffForOnlineOrder = async () => undefined,
} = {}) {
  return loadModuleWithMocks(servicePath, {
    "@/config/prisma.js": { default: prisma },
    "@/config/env.js": { default: {} },
    "@/shared/services/shipping.service.js": {
      estimateShippingFee: () => 30_000,
    },
    "@/modules/shipping/service/ghn.service.js": {
      calculateFee: async () => ({ fee: 25_000 }),
    },
    "@/modules/shipping/service/shipping.service.js": {
      getGhnShopId: () => "shop-4",
    },
    "@/modules/shipping/service/admin-address-mapper.service.js": {
      resolveAdministrativeAddressToGhn: async () => ({
        toDistrictId: 1,
        toWardCode: "0101",
      }),
    },
    "@/modules/client/service/client-location.service.js": {
      resolveNearestBranchForOrder,
    },
    "@/shared/utils/date.js": {
      parseOptionalDate: () => null,
    },
    "@/modules/client/service/client-service.helpers.js": {
      pagination: () => ({}),
      toNumber: (value) => Number(value || 0),
    },
    "../client-service-staff.service.js": {
      notifyServiceStaffForOnlineOrder,
    },
  });
}

test("online checkout derives branch, prefers GHN fee, and creates a pending COD order", async () => {
  const creates = [];
  const histories = [];
  const notifications = [];
  const service = await loadOnlineOrderService({
    prisma: {
      product: {
        findMany: async () => [
          {
            id: 3,
            name: "Robot",
            sku: "RR-3",
            priceOnline: 1_200_000,
            weight: 800,
          },
        ],
      },
      $transaction: async (callback) =>
        callback({
          order: {
            create: async (query) => {
              creates.push(toPlain(query));
              return { id: 51, createdAt: "2026-07-28T00:00:00.000Z" };
            },
            update: async () => ({
              id: 51,
              code: "RBV-20260728-ABC123",
              branchId: 4,
              status: "PENDING_CONFIRMATION",
              paymentMethod: "COD",
              totalAmount: "1225000",
              shippingFee: "25000",
              items: [{ id: 1, price: "1200000", quantity: 1 }],
              payments: [{ id: 1, amount: "1225000", status: "PENDING" }],
            }),
          },
          orderStatusHistory: {
            create: async (query) => histories.push(toPlain(query)),
          },
        }),
    },
    resolveNearestBranchForOrder: async () => ({
      id: 4,
      email: "branch@example.test",
    }),
    notifyServiceStaffForOnlineOrder: async (_tx, order) =>
      notifications.push(toPlain(order)),
  });

  const order = await service.createOnlineOrder(7, {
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
  });

  assert.equal(creates[0].data.branchId, 4);
  assert.equal(creates[0].data.shippingFee, 25_000);
  assert.equal(creates[0].data.totalAmount, 1_225_000);
  assert.deepEqual(creates[0].data.payments, {
    create: { method: "COD", amount: 1_225_000, status: "PENDING" },
  });
  assert.deepEqual(histories, [
    {
      data: {
        orderId: 51,
        oldStatus: null,
        newStatus: "PENDING_CONFIRMATION",
        changedBy: 7,
      },
    },
  ]);
  assert.equal(notifications[0].id, 51);
  assert.equal(order.totalAmount, 1_225_000);
  assert.equal(order.shippingFee, 25_000);
});
