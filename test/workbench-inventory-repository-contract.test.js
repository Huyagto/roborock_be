import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPath = path.join(directory, "../src/modules/workbench/repository/workbench-inventory.repository.js");

function toPlainData(value) {
  return JSON.parse(JSON.stringify(value));
}

function createRepository(prisma) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": { ROLES: { WAREHOUSE_STAFF: "WAREHOUSE_STAFF" } },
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
      notifyRole: async () => undefined,
      notifyUsers: async () => undefined,
    },
  });
}

test("inventory listing clamps negative values and keeps reserved stock out of sellable stock", async () => {
  const calls = [];
  const repository = await createRepository({
    inventory: {
      findMany: async (query) => {
        calls.push(query);
        return [
          { id: 1, availableQuantity: "8", reservedQuantity: "3" },
          { id: 2, availableQuantity: "-2", reservedQuantity: "1" },
          { id: 3, availableQuantity: "4", reservedQuantity: "9" },
        ];
      },
    },
  });

  const rows = await repository.listInventory({ branchIds: [4], warehouseId: "7", search: "S8" });

  assert.deepEqual(toPlainData(rows.map((row) => ({ id: row.id, sellableQuantity: row.sellableQuantity }))), [
    { id: 1, sellableQuantity: 5 },
    { id: 2, sellableQuantity: 0 },
    { id: 3, sellableQuantity: 0 },
  ]);
  assert.deepEqual(toPlainData(calls[0].where), {
    warehouse: { branchId: { in: [4] } },
    warehouseId: 7,
    OR: [
      { product: { name: { contains: "S8", mode: "insensitive" } } },
      { product: { sku: { contains: "S8", mode: "insensitive" } } },
    ],
  });
});

test("transfer listing scopes both source and destination branch and accepts a status filter", async () => {
  const calls = [];
  const repository = await createRepository({
    transferRequest: {
      findMany: async (query) => {
        calls.push(query);
        return [];
      },
    },
  });

  await repository.listTransfers({ branchIds: [2, 5], status: "IN_TRANSIT" });

  assert.deepEqual(toPlainData(calls[0].where), {
    OR: [
      { fromWarehouse: { branchId: { in: [2, 5] } } },
      { toWarehouse: { branchId: { in: [2, 5] } } },
    ],
    status: "IN_TRANSIT",
  });
});
