import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPath = path.join(
  directory,
  "../src/modules/workbench/repository/workbench-procurement.repository.js",
);

function toPlainData(value) {
  return JSON.parse(JSON.stringify(value));
}

async function createRepository({ prisma, notifications = [] }) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      ROLES: {
        BOD: "BOD",
        OPERATIONS_MANAGER: "OPERATIONS_MANAGER",
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
        WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
      },
    },
    "@/modules/inventory-workflows/service/allocation.service.js": {
      proposeCustomerOrderAllocations: async () => [],
    },
    "@/modules/workbench/repository/workbench.selectors.js": {
      IMPORT_RECEIPT_ITEM_SELECT: {},
      PROCUREMENT_ITEM_SELECT: {},
      PROCUREMENT_REQUEST_WORKBENCH_SELECT: {},
      PRODUCT_BASIC_SELECT: {},
      PRODUCT_WITH_STOCK_PRICING_SELECT: {},
      SUPPLIER_BASIC_SELECT: {},
      TRANSFER_ITEM_SELECT: {},
      USER_NAME_EMAIL_SELECT: {},
      USER_NAME_SELECT: {},
      WAREHOUSE_WITH_BRANCH_SELECT: {},
    },
    "@/modules/workbench/repository/workbench-shared.repository.js": {
      notifyRole: async (_tx, payload) => notifications.push(payload),
      notifyUsers: async () => undefined,
    },
  });
}

test("sourcing snapshot excludes destination stock and clamps reserved inventory", async () => {
  const calls = [];
  const repository = await createRepository({
    prisma: {
      inventory: {
        findMany: async (query) => {
          calls.push(query);
          return [
            { warehouseId: 8, productId: 4, availableQuantity: 6, reservedQuantity: 2 },
            { warehouseId: 9, productId: 4, availableQuantity: 1, reservedQuantity: 3 },
          ];
        },
      },
    },
  });

  const snapshot = await repository.buildProcurementSourcingSnapshot(["4"], "12");

  assert.deepEqual(toPlainData(snapshot.availability), [
    { warehouseId: 8, productId: 4, availableQuantity: 6, reservedQuantity: 2, transferableQuantity: 4 },
    { warehouseId: 9, productId: 4, availableQuantity: 1, reservedQuantity: 3, transferableQuantity: 0 },
  ]);
  assert.deepEqual(toPlainData(calls[0].where), {
    productId: { in: [4] },
    warehouseId: { not: 12 },
  });
});

test("internal procurement transfer updates the request and notifies the source supervisor", async () => {
  const notifications = [];
  const transferCreates = [];
  const requestUpdates = [];
  const audits = [];
  const repository = await createRepository({
    notifications,
    prisma: {
      $transaction: async (callback) => callback({
        auditLog: {
          create: async (payload) => audits.push(payload),
        },
        procurementRequest: {
          findUnique: async () => ({
            id: 17,
            status: "OPS_REVIEWING",
            note: "Need stock",
            warehouseId: 12,
            warehouse: { id: 12, branch: { id: 5, name: "Destination" } },
            items: [{ productId: 4, quantity: 2, product: { id: 4, name: "S8" } }],
          }),
          update: async (payload) => {
            requestUpdates.push(payload);
            return { id: 17, status: "OPS_REVIEWING" };
          },
        },
        transferRequest: {
          create: async (payload) => {
            transferCreates.push(payload);
            return {
              id: 61,
              fromWarehouse: { name: "Source", branch: { id: 2 } },
              toWarehouse: { name: "Destination Warehouse", branch: { name: "Destination" } },
            };
          },
        },
      }),
    },
  });

  const result = await repository.createProcurementInternalTransfer({
    procurementRequestId: 17,
    sourceWarehouseId: 8,
    actorId: 3,
    sourcingSnapshot: { availability: [] },
  });

  assert.deepEqual(toPlainData(result), {
    procurementRequest: { id: 17, status: "OPS_REVIEWING" },
    transfer: {
      id: 61,
      fromWarehouse: { name: "Source", branch: { id: 2 } },
      toWarehouse: { name: "Destination Warehouse", branch: { name: "Destination" } },
    },
  });
  assert.equal(transferCreates[0].data.fromWarehouseId, 8);
  assert.equal(transferCreates[0].data.toWarehouseId, 12);
  assert.equal(requestUpdates[0].data.sourcingDecision, "INTERNAL_TRANSFER");
  assert.equal(notifications[0].roleName, "STORE_SUPERVISOR");
  assert.equal(notifications[0].branchId, 2);
  assert.equal(audits[0].data.action, "ops.source.selected");
});
