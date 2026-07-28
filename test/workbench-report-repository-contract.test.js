import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPaths = {
  branchReport: path.join(
    directory,
    "../src/modules/reporting/repository/reporting-notification.repository.js",
  ),
  inventoryReport: path.join(
    directory,
    "../src/modules/inventory/repository/inventory-stock-report.repository.js",
  ),
  posInvoice: path.join(
    directory,
    "../src/modules/pos/repository/pos-invoice.repository.js",
  ),
};

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadReportRepository({
  repositoryPath,
  prisma,
  notifyRole = async () => undefined,
  notifyUsers = async () => undefined,
} = {}) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      ROLES: {
        OPERATIONS_MANAGER: "OPERATIONS_MANAGER",
        BOD: "BOD",
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
      },
    },
    "@/modules/customer-care/repository/customer-care.normalizers.js": {
      normalizeOrderCustomer: (order) => order,
    },
    "@/modules/customer-care/repository/customer-care.selectors.js": {
      CUSTOMER_CONTACT_SELECT: { id: true },
      ONLINE_ORDER_WORKBENCH_SELECT: { id: true },
    },
    "@/modules/pos/repository/pos.selectors.js": {
      POS_ORDER_WORKBENCH_SELECT: { id: true },
    },
    "@/modules/inventory/repository/inventory.selectors.js": {
      PRODUCT_BASIC_SELECT: { id: true },
      USER_NAME_EMAIL_SELECT: { id: true },
      USER_NAME_SELECT: { id: true },
      WAREHOUSE_WITH_BRANCH_SELECT: { id: true },
    },
    "@/modules/reporting/domain/reporting.constants.js": {
      ACTIVE_FAULTY_STATUSES: ["PENDING"],
      ACTIVE_ONLINE_ORDER_STATUSES: ["PREPARING"],
      POS_REVENUE_STATUSES: ["PAID", "COMPLETED"],
    },
    "@/modules/reporting/domain/reporting.normalizers.js": {
      decimalToNumber: (value) => Number(value || 0),
    },
    "@/modules/pos/repository/pos.normalizers.js": {
      normalizePosOrder: (order) => order,
    },
    "@/shared/notifications/operational-notification.repository.js": {
      notifyRole,
      notifyUsers,
    },
  });
}

test("branch report notifies Operations and BOD with the submitted summary", async () => {
  const notifications = [];
  const repository = await loadReportRepository({
    repositoryPath: repositoryPaths.branchReport,
    prisma: {
      $transaction: async (callback) =>
        callback({
          branch: {
            findUnique: async () => ({ id: 4, name: "District 1" }),
          },
        }),
    },
    notifyRole: async (_db, input) => notifications.push(toPlain(input)),
  });

  const report = await repository.sendBranchReport({
    branchId: 4,
    summary: {
      posRevenue: 10_000,
      onlineRevenue: 20_000,
      posOrders: 2,
      onlineOrders: 3,
      faultyProducts: 1,
    },
    note: "All good",
  });

  assert.equal(report.branch.name, "District 1");
  assert.deepEqual(
    notifications.map((notification) => notification.roleName),
    ["OPERATIONS_MANAGER", "BOD"],
  );
  assert.match(notifications[0].message, /Doanh thu POS: 10000/);
});

test("low-stock alerts retain branch and warehouse scope with the requested threshold", async () => {
  let query;
  const repository = await loadReportRepository({
    repositoryPath: repositoryPaths.inventoryReport,
    prisma: {
      inventory: {
        findMany: async (input) => {
          query = toPlain(input);
          return [];
        },
      },
    },
  });

  const alerts = await repository.listLowStockAlerts({
    branchIds: [4],
    warehouseId: 8,
    threshold: 3,
  });

  assert.deepEqual(alerts, []);
  assert.deepEqual(query.where, {
    warehouse: { branchId: { in: [4] } },
    warehouseId: 8,
    availableQuantity: { lte: 3 },
  });
});

test("POS invoice remains branch-scoped and is normalized for the workbench", async () => {
  let query;
  const repository = await loadReportRepository({
    repositoryPath: repositoryPaths.posInvoice,
    prisma: {
      posOrder: {
        findFirst: async (input) => {
          query = toPlain(input);
          return { id: 71, totalAmount: "1200000" };
        },
      },
    },
  });

  const invoice = await repository.getPosOrderInvoice({
    branchIds: [4],
    id: 71,
  });

  assert.deepEqual(query.where, {
    id: 71,
    branchId: { in: [4] },
  });
  assert.equal(invoice.id, 71);
});
