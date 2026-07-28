import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const assignmentRepositoryPath = path.join(
  directory,
  "../src/modules/transfers/repository/transfer-assignment.repository.js",
);
const workflowRepositoryPath = path.join(
  directory,
  "../src/modules/transfers/repository/transfer-workflow.repository.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadTransferRepository({
  repositoryPath,
  prisma,
  notifyRole = async () => undefined,
  notifyUsers = async () => undefined,
} = {}) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      ROLES: {
        WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
        OPERATIONS_MANAGER: "OPERATIONS_MANAGER",
      },
    },
    "@/modules/inventory-workflows/service/allocation.service.js": {
      proposeCustomerOrderAllocations: async () => [],
    },
    "@/modules/inventory/repository/inventory.selectors.js": {
      IMPORT_RECEIPT_ITEM_SELECT: { id: true },
      PRODUCT_BASIC_SELECT: { id: true },
      PRODUCT_WITH_STOCK_PRICING_SELECT: { id: true },
      SUPPLIER_BASIC_SELECT: { id: true },
      USER_NAME_EMAIL_SELECT: { id: true },
      USER_NAME_SELECT: { id: true },
      WAREHOUSE_WITH_BRANCH_SELECT: { id: true },
    },
    "@/modules/transfers/repository/transfers.selectors.js": {
      TRANSFER_ITEM_SELECT: { id: true },
    },
    "@/shared/notifications/operational-notification.repository.js": {
      notifyRole,
      notifyUsers,
    },
    "@/shared/persistence/operational-transaction-options.js": {
      OPERATIONAL_TRANSACTION_OPTIONS: {},
    },
  });
}

test("transfer listing scopes both source and destination branches before filtering status", async () => {
  let query;
  const repository = await loadTransferRepository({
    repositoryPath: assignmentRepositoryPath,
    prisma: {
      transferRequest: {
        findMany: async (input) => {
          query = toPlain(input);
          return [];
        },
      },
    },
  });

  await repository.listTransfers({ branchIds: [4], status: "IN_TRANSIT" });

  assert.deepEqual(query.where, {
    OR: [
      { fromWarehouse: { branchId: { in: [4] } } },
      { toWarehouse: { branchId: { in: [4] } } },
    ],
    status: "IN_TRANSIT",
  });
});

test("creating a transfer stores item quantities and notifies the source supervisor", async () => {
  const notifications = [];
  const repository = await loadTransferRepository({
    repositoryPath: workflowRepositoryPath,
    prisma: {
      $transaction: async (callback) =>
        callback({
          transferRequest: {
            create: async (query) => ({
              id: 71,
              ...query.data,
              fromWarehouse: { branch: { id: 4, name: "District 1" } },
              requester: { fullName: "Warehouse" },
            }),
          },
        }),
    },
    notifyRole: async (_db, input) => notifications.push(toPlain(input)),
  });

  const transfer = await repository.createTransferRequest({
    requestedBy: 9,
    fromWarehouseId: 8,
    toWarehouseId: 12,
    note: "Restock showroom",
    items: [{ productId: 3, quantity: 2 }],
  });

  assert.equal(transfer.id, 71);
  assert.deepEqual(notifications, [
    {
      roleName: "STORE_SUPERVISOR",
      branchId: 4,
      title: "Yêu cầu bổ sung/chuyển hàng #71",
      message:
        "Warehouse gửi yêu cầu từ District 1. Cần supervisor duyệt trước khi ops xử lý.",
    },
  ]);
});
