import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPaths = {
  faulty: path.join(
    directory,
    "../src/modules/inventory/repository/inventory-faulty.repository.js",
  ),
  stocktaking: path.join(
    directory,
    "../src/modules/inventory/repository/inventory-stocktaking.repository.js",
  ),
};

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadStockRepository({
  repositoryPath,
  prisma,
  notifyRole = async () => undefined,
  notifyUsers = async () => undefined,
} = {}) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      ROLES: {
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
        OPERATIONS_MANAGER: "OPERATIONS_MANAGER",
        TECHNICAL_STAFF: "TECHNICAL_STAFF",
      },
    },
    "@/modules/inventory-workflows/service/allocation.service.js": {
      proposeCustomerOrderAllocations: async () => [],
    },
    "@/modules/inventory/repository/inventory.selectors.js": {
      IMPORT_RECEIPT_ITEM_SELECT: { id: true },
      PROCUREMENT_ITEM_SELECT: { id: true },
      PROCUREMENT_REQUEST_WORKBENCH_SELECT: { id: true },
      PRODUCT_BASIC_SELECT: { id: true },
      PRODUCT_WITH_STOCK_PRICING_SELECT: { id: true },
      SUPPLIER_BASIC_SELECT: { id: true },
      TRANSFER_ITEM_SELECT: { id: true },
      USER_NAME_EMAIL_SELECT: { id: true },
      USER_NAME_SELECT: { id: true },
      WAREHOUSE_WITH_BRANCH_SELECT: { id: true },
    },
    "@/shared/notifications/operational-notification.repository.js": {
      notifyRole,
      notifyUsers,
    },
  });
}

test("faulty product listing retains branch scope, status, and replacement eligibility", async () => {
  let query;
  const repository = await loadStockRepository({
    repositoryPath: repositoryPaths.faulty,
    prisma: {
      faultyProduct: {
        findMany: async (input) => {
          query = toPlain(input);
          return [];
        },
      },
    },
  });

  await repository.listFaultyProducts({
    branchIds: [4],
    status: "PENDING",
    warehouseReplacementOnly: true,
  });

  assert.deepEqual(query.where, {
    warehouse: { branchId: { in: [4] } },
    status: "PENDING",
    OR: [
      { afterSalesCaseId: null },
      { status: { not: "PENDING" } },
      {
        afterSalesCase: {
          status: "REPLACEMENT_APPROVED",
          approvedBy: { not: null },
          approvedAt: { not: null },
        },
      },
    ],
  });
});

test("stocktaking creation records current inventory as the system snapshot", async () => {
  const creates = [];
  const repository = await loadStockRepository({
    repositoryPath: repositoryPaths.stocktaking,
    prisma: {
      $transaction: async (callback) =>
        callback({
          inventory: {
            findUnique: async () => ({ availableQuantity: 5 }),
          },
          stocktaking: {
            create: async (query) => {
              creates.push(toPlain(query));
              return { id: 91, ...query.data };
            },
          },
        }),
    },
  });

  const stocktaking = await repository.createStocktaking({
    warehouseId: 8,
    createdBy: 9,
    note: "Monthly count",
    items: [{ productId: 3, actualQuantity: 4 }],
  });

  assert.equal(stocktaking.id, 91);
  assert.deepEqual(creates[0].data, {
    warehouseId: 8,
    createdBy: 9,
    note: "Monthly count",
    items: {
      create: [
        {
          productId: 3,
          systemQuantity: 5,
          actualQuantity: 4,
        },
      ],
    },
  });
});
