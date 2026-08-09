import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPath = path.join(
  directory,
  "../src/modules/inventory/repository/inventory-read.repository.js",
);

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
    "@/modules/inventory/repository/inventory.selectors.js": {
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
    "@/shared/notifications/operational-notification.repository.js": {
      notifyRole: async () => undefined,
      notifyUsers: async () => undefined,
    },
    "@/shared/persistence/operational-transaction-options.js": {
      OPERATIONAL_TRANSACTION_OPTIONS: {},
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

test("inventory history exposes linked source details and movement evidence", async () => {
  let query;
  const repository = await createRepository({
    inventoryTransaction: {
      findMany: async (input) => {
        query = input;
        return [];
      },
    },
  });

  await repository.listInventoryTransactions({ branchIds: [4] });

  assert.equal(query.select.creator.select.email, true);
  assert.equal(query.select.creator.select.role.select.name, true);
  assert.equal(query.select.importReceipt.select.evidence.select.url, true);
  assert.equal(query.select.posOrder.select.outboundEvidenceUrl, true);
  assert.equal(query.select.onlineOrder.select.outboundEvidenceUrl, true);
  assert.deepEqual(toPlainData(query.select.transferRequest.select.movements.where), {
    evidenceUrl: { not: null },
  });
  assert.equal(
    query.select.transferRequest.select.movements.select.items.select.productId,
    true,
  );
});

