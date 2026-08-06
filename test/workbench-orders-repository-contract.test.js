import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPaths = {
  onlineOrders: path.join(
    directory,
    "../src/modules/customer-care/repository/online-order.repository.js",
  ),
  posOrders: path.join(
    directory,
    "../src/modules/pos/repository/pos-order.repository.js",
  ),
};

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadOrdersRepository({
  repositoryPath = repositoryPaths.onlineOrders,
  prisma,
  notifyRole = async () => undefined,
  notifyUsers = async () => undefined,
} = {}) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      ROLES: {
        CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
        WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
      },
    },
    "@/modules/pos/repository/pos.selectors.js": {
      CUSTOMER_CONTACT_SELECT: { id: true },
      POS_ORDER_WORKBENCH_SELECT: { id: true },
    },
    "@/modules/pos/repository/pos.normalizers.js": {
      decimalToNumber: (value) => Number(value || 0),
      decodePosOrderNote: () => ({ note: "", meta: {} }),
      encodePosOrderNote: (note) => note,
      normalizePosOrder: (order) => ({
        ...order,
        totalAmount: Number(order.totalAmount || 0),
      }),
    },
    "@/modules/customer-care/repository/customer-care.normalizers.js": {
      normalizeOrderCustomer: (order) => ({
        ...order,
        normalized: "online",
      }),
      splitShippingAddress: () => ({}),
    },
    "@/modules/customer-care/repository/customer-care.selectors.js": {
      CUSTOMER_CONTACT_SELECT: { id: true },
      ONLINE_ORDER_WORKBENCH_SELECT: { id: true },
    },
    "@/modules/inventory/repository/inventory-order-allocation.repository.js": {
      releaseOrderAllocationsForBranchChange: async () => undefined,
      settleOrderAllocations: async () => undefined,
    },
    "@/modules/payment/service/cod-payment.service.js": {
      settleCodPaymentOnDelivery: async () => undefined,
    },
    "@/modules/inventory/repository/inventory-reservation.repository.js": {
      applyBranchInventoryConsumption: async () => [],
      consumePosInventory: async () => [],
      planBranchInventoryConsumption: async () => [],
      releasePosInventory: async () => undefined,
      reservePosInventory: async () => [],
    },
    "@/shared/notifications/operational-notification.repository.js": {
      notifyRole,
      notifyUsers,
    },
  });
}

test("POS order listing applies the actor branch scope and normalizes totals", async () => {
  let query;
  const repository = await loadOrdersRepository({
    repositoryPath: repositoryPaths.posOrders,
    prisma: {
      posOrder: {
        findMany: async (input) => {
          query = toPlain(input);
          return [{ id: 41, totalAmount: "1200000" }];
        },
      },
    },
  });

  const orders = await repository.listPosOrders({
    branchIds: [4],
    status: "PAID",
  });

  assert.deepEqual(query.where, {
    branchId: { in: [4] },
    status: "PAID",
  });
  assert.equal(orders[0].totalAmount, 1_200_000);
});

test("online shipping status records tracking data, status history, and customer notification", async () => {
  const orderUpdates = [];
  const statusHistory = [];
  const customerNotifications = [];
  const repository = await loadOrdersRepository({
    prisma: {
      order: {
        findUnique: async () => ({ id: 51 }),
      },
      $transaction: async (callback) =>
        callback({
          order: {
            findUnique: async () => ({
              id: 51,
              status: "READY_TO_SHIP",
              branchId: 4,
              customerId: 7,
              branch: { name: "District 1" },
            }),
            update: async (query) => orderUpdates.push(toPlain(query)),
          },
          orderStatusHistory: {
            create: async (query) => statusHistory.push(toPlain(query)),
          },
        }),
    },
    notifyUsers: async (_db, recipients, notification) => {
      customerNotifications.push({ recipients: toPlain(recipients), notification: toPlain(notification) });
    },
  });

  const order = await repository.updateOnlineOrderStatus(51, {
    status: "SHIPPING",
    actorId: 9,
    shipping: {
      shippingProvider: "GHN",
      shippingOrderCode: "GHN-51",
      trackingUrl: "https://tracking.example.test/GHN-51",
    },
  });

  assert.equal(order.normalized, "online");
  assert.deepEqual(orderUpdates[0].data, {
    status: "SHIPPING",
    assignedStaffId: 9,
    shippedAt: orderUpdates[0].data.shippedAt,
    shippingProvider: "GHN",
    shippingOrderCode: "GHN-51",
    trackingUrl: "https://tracking.example.test/GHN-51",
    trackingNumber: "GHN-51",
  });
  assert.deepEqual(statusHistory, [
    {
      data: {
        orderId: 51,
        oldStatus: "READY_TO_SHIP",
        newStatus: "SHIPPING",
        changedBy: 9,
      },
    },
  ]);
  assert.deepEqual(customerNotifications, [
    {
      recipients: [{ id: 7 }],
      notification: {
        title: "Đơn hàng #51 đang giao",
        message: "Đơn hàng của bạn đã được bàn giao để vận chuyển.",
      },
    },
  ]);
});
