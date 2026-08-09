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
    "@/shared/persistence/operational-transaction-options.js": {
      OPERATIONAL_TRANSACTION_OPTIONS: {
        isolationLevel: "Serializable",
      },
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
  const itemBatches = [];
  let inventoryReads = 0;
  const snapshotOne = new Date("2026-08-09T08:00:00.000Z");
  const snapshotTwo = new Date("2026-08-09T08:01:00.000Z");
  const repository = await loadStockRepository({
    repositoryPath: repositoryPaths.stocktaking,
    prisma: {
      $transaction: async (callback) =>
        callback({
          inventory: {
            findMany: async () => {
              inventoryReads += 1;
              return [
                { productId: 3, availableQuantity: 5, updatedAt: snapshotOne },
                { productId: 4, availableQuantity: 0, updatedAt: snapshotTwo },
              ];
            },
          },
          stocktaking: {
            findFirst: async () => null,
            create: async (query) => {
              creates.push(toPlain(query));
              return {
                id: 91,
                status: "COUNTING",
                version: 1,
                createdAt: new Date("2026-08-09T08:02:00.000Z"),
                warehouse: {
                  id: 8,
                  name: "Kho chi nhánh",
                  branch: { id: 2, name: "Chi nhánh" },
                },
                creator: { id: 9, fullName: "Warehouse Staff" },
                ...query.data,
              };
            },
          },
          stocktakingItem: {
            createMany: async (query) => {
              itemBatches.push(toPlain(query));
              return { count: query.data.length };
            },
          },
        }),
    },
  });

  const stocktaking = await repository.createStocktaking({
    warehouseId: 8,
    createdBy: 9,
    note: "Monthly count",
  });

  assert.equal(stocktaking.id, 91);
  assert.equal(stocktaking.summary.totalItems, 2);
  assert.equal(inventoryReads, 1);
  assert.deepEqual(creates[0].data, {
    warehouseId: 8,
    createdBy: 9,
    note: "Monthly count",
    status: "COUNTING",
  });
  assert.deepEqual(itemBatches[0].data, [
    {
      stocktakingId: 91,
      productId: 3,
      systemQuantity: 5,
      actualQuantity: 5,
      difference: null,
      status: "UNCHECKED",
      inventoryUpdatedAtSnapshot: snapshotOne.toISOString(),
    },
    {
      stocktakingId: 91,
      productId: 4,
      systemQuantity: 0,
      actualQuantity: 0,
      difference: null,
      status: "UNCHECKED",
      inventoryUpdatedAtSnapshot: snapshotTwo.toISOString(),
    },
  ]);
  assert.equal(itemBatches[0].data.length, 2);
  assert.deepEqual(itemBatches[0], {
    data: itemBatches[0].data,
  });
});

test("cancelling an unfinished stocktaking preserves details and does not mutate inventory", async () => {
  let readCount = 0;
  let updateInput;
  const repository = await loadStockRepository({
    repositoryPath: repositoryPaths.stocktaking,
    prisma: {
      $transaction: async (callback) =>
        callback({
          stocktaking: {
            findFirst: async () => {
              readCount += 1;
              return readCount === 1
                ? {
                    id: 91,
                    status: "COUNTING",
                    version: 2,
                    note: "Phiếu thử",
                    createdBy: 10,
                  }
                : {
                    id: 91,
                    status: "REJECTED",
                    version: 3,
                    note: "Phiếu thử\nLý do hủy: Tạo nhầm kho",
                  };
            },
            updateMany: async (input) => {
              updateInput = toPlain(input);
              return { count: 1 };
            },
          },
          stocktakingItem: {
            findMany: async () => [],
          },
        }),
    },
  });

  const result = await repository.cancelStocktaking({
    id: 91,
    branchIds: [4],
    actorId: 10,
    note: "Tạo nhầm kho",
  });

  assert.equal(result.status, "REJECTED");
  assert.deepEqual(updateInput.where, {
    id: 91,
    status: "COUNTING",
    version: 2,
  });
  assert.equal(updateInput.data.status, "REJECTED");
  assert.equal(
    updateInput.data.note,
    "Phiếu thử\nLý do hủy: Tạo nhầm kho",
  );
});

test("submitting a count rejects untouched quantities that were not confirmed", async () => {
  let countReads = 0;
  const repository = await loadStockRepository({
    repositoryPath: repositoryPaths.stocktaking,
    prisma: {
      $transaction: async (callback) =>
        callback({
          stocktaking: {
            findFirst: async () => ({
              id: 94,
              status: "COUNTING",
              version: 1,
              createdBy: 10,
              submittedAt: null,
              warehouse: {
                id: 4,
                name: "Kho thử",
                branch: { id: 7, name: "Chi nhánh thử" },
              },
            }),
          },
          stocktakingItem: {
            count: async () => {
              countReads += 1;
              return countReads === 1 ? 1 : 0;
            },
          },
        }),
    },
  });

  await assert.rejects(
    repository.submitStocktaking({
      id: 94,
      branchIds: [7],
      actorId: 10,
    }),
    (error) => error.code === "STOCKTAKING_INCOMPLETE",
  );
});

test("saving counted stocktaking items does not mutate inventory", async () => {
  const snapshot = new Date("2026-08-09T09:00:00.000Z");
  let itemReadCount = 0;
  let itemUpdate;
  const baseItem = {
    id: 12,
    stocktakingId: 91,
    productId: 3,
    systemQuantity: 5,
    actualQuantity: null,
    difference: null,
    note: null,
    status: "UNCHECKED",
    countedAt: null,
    reviewedAt: null,
    reviewNote: null,
    inventoryUpdatedAtSnapshot: snapshot,
    version: 1,
    product: { id: 3, name: "Roborock Test", sku: "RR-TEST" },
    counter: null,
    reviewer: null,
  };
  const updatedItem = {
    ...baseItem,
    actualQuantity: 4,
    difference: -1,
    note: "Thiếu một máy",
    status: "DISCREPANCY",
    countedAt: new Date("2026-08-09T09:05:00.000Z"),
    version: 2,
  };

  const repository = await loadStockRepository({
    repositoryPath: repositoryPaths.stocktaking,
    prisma: {
      $transaction: async (callback) => callback({
        inventory: {
          findMany: async () => [{
            id: 7,
            productId: 3,
            availableQuantity: 5,
            updatedAt: snapshot,
          }],
        },
        stocktaking: {
          findFirst: async (query) => {
            if (query.select.warehouseId) {
              return { id: 91, status: "COUNTING", warehouseId: 8 };
            }
            return {
              id: 91,
              status: "COUNTING",
              version: 1,
              note: null,
              createdAt: new Date("2026-08-09T09:00:00.000Z"),
              warehouse: {
                id: 8,
                name: "Kho chi nhánh",
                branch: { id: 2, name: "Chi nhánh" },
              },
              creator: { id: 9, fullName: "Warehouse Staff" },
              confirmer: null,
            };
          },
        },
        stocktakingItem: {
          findMany: async (query) => {
            if (!query.where.id) return [{ status: updatedItem.status, difference: -1 }];
            itemReadCount += 1;
            return itemReadCount === 1 ? [baseItem] : [updatedItem];
          },
          updateMany: async (query) => {
            itemUpdate = query;
            return { count: 1 };
          },
        },
      }),
    },
  });

  const result = await repository.saveStocktakingItems({
    id: 91,
    branchIds: [2],
    actorId: 9,
    items: [{
      itemId: 12,
      actualQuantity: 4,
      note: "Thiếu một máy",
      version: 1,
    }],
  });

  assert.equal(result.items[0].status, "DISCREPANCY");
  assert.equal(result.stocktaking.summary.pendingReviewItems, 1);
  assert.deepEqual(toPlain(itemUpdate.where), { id: 12, version: 1 });
  assert.equal(itemUpdate.data.actualQuantity, 4);
  assert.equal(itemUpdate.data.difference, -1);
  assert.equal(itemUpdate.data.status, "DISCREPANCY");
});

test("confirming a discrepancy adjusts inventory and records a transaction", async () => {
  const snapshot = new Date("2026-08-09T10:00:00.000Z");
  let inventoryUpdate;
  let inventoryTransaction;
  let ticketUpdate;
  const item = {
    id: 13,
    stocktakingId: 92,
    productId: 3,
    systemQuantity: 5,
    actualQuantity: 6,
    difference: 1,
    note: "Thừa một máy",
    status: "DISCREPANCY",
    countedAt: new Date("2026-08-09T10:05:00.000Z"),
    reviewedAt: null,
    reviewNote: null,
    inventoryUpdatedAtSnapshot: snapshot,
    version: 2,
    product: { id: 3, name: "Roborock Test", sku: "RR-TEST" },
    counter: { id: 9, fullName: "Warehouse Staff" },
    reviewer: null,
  };
  const reviewedItem = {
    ...item,
    status: "ADJUSTED",
    reviewNote: "Đã đối chiếu chứng từ",
    version: 3,
  };

  const repository = await loadStockRepository({
    repositoryPath: repositoryPaths.stocktaking,
    prisma: {
      $transaction: async (callback) => callback({
        inventory: {
          findUnique: async () => ({
            id: 7,
            availableQuantity: 5,
            updatedAt: snapshot,
          }),
          updateMany: async (query) => {
            inventoryUpdate = query;
            return { count: 1 };
          },
        },
        inventoryTransaction: {
          create: async (query) => {
            inventoryTransaction = query;
            return { id: 88 };
          },
        },
        stocktaking: {
          findFirst: async (query) => {
            if (Object.hasOwn(query.select, "createdBy")) {
              return {
                id: 92,
                status: "SUBMITTED",
                version: 4,
                createdBy: 9,
                warehouse: {
                  id: 8,
                  name: "Kho chi nhánh",
                  branch: { id: 2, name: "Chi nhánh" },
                },
              };
            }
            return {
              id: 92,
              status: "POSTED",
              version: 5,
              note: null,
              createdAt: snapshot,
              warehouse: {
                id: 8,
                name: "Kho chi nhánh",
                branch: { id: 2, name: "Chi nhánh" },
              },
              creator: { id: 9, fullName: "Warehouse Staff" },
              confirmer: { id: 5, fullName: "Supervisor" },
            };
          },
          updateMany: async (query) => {
            ticketUpdate = query;
            return { count: 1 };
          },
        },
        stocktakingItem: {
          findFirst: async () => item,
          updateMany: async () => ({ count: 1 }),
          count: async () => 0,
          findMany: async () => [{ status: "ADJUSTED", difference: 1 }],
          findUnique: async () => reviewedItem,
        },
        stockShortageRequest: {
          findUnique: async () => ({ id: 77, code: "SR-ST-92" }),
        },
      }),
    },
  });

  const result = await repository.reviewStocktakingItem({
    id: 92,
    branchIds: [2],
    actorId: 5,
    itemId: 13,
    decision: "CONFIRM",
    note: "Đã đối chiếu chứng từ",
    version: 2,
  });

  assert.equal(result.completed, true);
  assert.equal(result.item.status, "ADJUSTED");
  assert.deepEqual(toPlain(inventoryUpdate.where), {
    id: 7,
    availableQuantity: 5,
    updatedAt: snapshot.toISOString(),
  });
  assert.deepEqual(toPlain(inventoryUpdate.data), {
    availableQuantity: { increment: 1 },
  });
  assert.deepEqual(toPlain(inventoryTransaction.data), {
    warehouseId: 8,
    productId: 3,
    type: "STOCKTAKE_ADJUSTMENT",
    quantity: 1,
    stocktakingId: 92,
    createdBy: 5,
  });
  assert.equal(ticketUpdate.data.status, "POSTED");
});

test("review requests recount instead of overwriting inventory changed concurrently", async () => {
  const snapshot = new Date("2026-08-09T11:00:00.000Z");
  let itemUpdate;
  let ticketUpdate;
  const item = {
    id: 14,
    stocktakingId: 93,
    productId: 3,
    systemQuantity: 5,
    actualQuantity: 4,
    difference: -1,
    note: "Thiếu một máy",
    status: "DISCREPANCY",
    countedAt: new Date("2026-08-09T11:05:00.000Z"),
    reviewedAt: null,
    reviewNote: null,
    inventoryUpdatedAtSnapshot: snapshot,
    version: 2,
    product: { id: 3, name: "Roborock Test", sku: "RR-TEST" },
    counter: { id: 9, fullName: "Warehouse Staff" },
    reviewer: null,
  };

  const repository = await loadStockRepository({
    repositoryPath: repositoryPaths.stocktaking,
    prisma: {
      $transaction: async (callback) => callback({
        inventory: {
          findUnique: async () => ({
            id: 7,
            availableQuantity: 6,
            updatedAt: new Date("2026-08-09T11:06:00.000Z"),
          }),
        },
        stocktaking: {
          findFirst: async (query) => {
            if (Object.hasOwn(query.select, "createdBy")) {
              return {
                id: 93,
                status: "SUBMITTED",
                version: 3,
                createdBy: 9,
                warehouse: {
                  id: 8,
                  name: "Kho chi nhánh",
                  branch: { id: 2, name: "Chi nhánh" },
                },
              };
            }
            return {
              id: 93,
              status: "RECOUNT_REQUIRED",
              version: 4,
              note: null,
              createdAt: snapshot,
              warehouse: {
                id: 8,
                name: "Kho chi nhánh",
                branch: { id: 2, name: "Chi nhánh" },
              },
              creator: { id: 9, fullName: "Warehouse Staff" },
              confirmer: null,
            };
          },
          updateMany: async (query) => {
            ticketUpdate = query;
            return { count: 1 };
          },
        },
        stocktakingItem: {
          findFirst: async () => item,
          updateMany: async (query) => {
            itemUpdate = query;
            return { count: 1 };
          },
          count: async () => 0,
          findMany: async () => [{ status: "RECOUNT_REQUIRED", difference: -1 }],
          findUnique: async () => ({
            ...item,
            status: "RECOUNT_REQUIRED",
            reviewNote: "Tồn kho thay đổi sau thời điểm bắt đầu kiểm kê.",
            version: 3,
          }),
        },
      }),
    },
  });

  const result = await repository.reviewStocktakingItem({
    id: 93,
    branchIds: [2],
    actorId: 5,
    itemId: 14,
    decision: "CONFIRM",
    note: "Đã đối chiếu",
    version: 2,
  });

  assert.equal(result.inventoryChanged, true);
  assert.equal(result.completed, false);
  assert.equal(result.item.status, "RECOUNT_REQUIRED");
  assert.equal(itemUpdate.data.status, "RECOUNT_REQUIRED");
  assert.equal(ticketUpdate.data.status, "RECOUNT_REQUIRED");
});
