import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";
import { calculateCodDeposit } from "../src/modules/orders/domain/cod-deposit.policy.js";

test("COD deposit tiers preserve the amount paid and remaining balance", () => {
  assert.deepEqual(calculateCodDeposit(150_000), { depositAmount: 150_000, codAmountDue: 0 });
  assert.deepEqual(calculateCodDeposit(4_999_999), { depositAmount: 200_000, codAmountDue: 4_799_999 });
  assert.deepEqual(calculateCodDeposit(5_000_000), { depositAmount: 250_000, codAmountDue: 4_750_000 });
  assert.deepEqual(calculateCodDeposit(15_000_000), { depositAmount: 750_000, codAmountDue: 14_250_000 });
  assert.deepEqual(calculateCodDeposit(15_000_001), { depositAmount: 1_500_000, codAmountDue: 13_500_001 });
});

const directory = path.dirname(fileURLToPath(import.meta.url));

test("COD delivery settles the pending payment exactly once", async () => {
  const updates = [];
  const service = await loadModuleWithMocks(
    path.join(directory, "../src/modules/payment/service/cod-payment.service.js"),
    {
      "@/config/prisma.js": { default: {} },
    },
  );
  const tx = {
    order: { findUnique: async () => ({ id: 51, paymentMethod: "COD", totalAmount: 1_100_000 }) },
    payment: {
      findFirst: async () => ({ id: 8, status: "PENDING", transactionCode: null }),
      update: async (query) => { updates.push(query); return query.data; },
    },
  };
  const paidAt = new Date("2026-08-06T03:00:00.000Z");

  await service.settleCodPaymentOnDelivery(tx, 51, paidAt);

  assert.deepEqual(JSON.parse(JSON.stringify(updates)), [{
    where: { id: 8 },
    data: {
      amount: 1_100_000,
      status: "SUCCEEDED",
      paidAt: paidAt.toISOString(),
      transactionCode: "COD-51",
    },
  }]);
});

test("changing order branch releases confirmed stock and cancels old allocations", async () => {
  const inventoryUpdates = [];
  const itemUpdates = [];
  const allocationUpdates = [];
  const repository = await loadModuleWithMocks(
    path.join(directory, "../src/modules/inventory/repository/inventory-order-allocation.repository.js"),
    {
      "@/shared/domain/device-code.js": { buildDeviceCode: () => "SERIAL" },
    },
  );
  const tx = {
    inventoryAllocation: {
      findMany: async () => [
        { id: 1, status: "CONFIRMED", warehouseId: 8, productId: 3, orderItemId: 11, quantity: 2 },
        { id: 2, status: "PROPOSED", warehouseId: 8, productId: 4, orderItemId: 12, quantity: 1 },
      ],
      update: async (query) => allocationUpdates.push(query),
    },
    inventory: {
      updateMany: async (query) => { inventoryUpdates.push(query); return { count: 1 }; },
    },
    orderItem: { updateMany: async (query) => { itemUpdates.push(query); return { count: 1 }; } },
  };

  await repository.releaseOrderAllocationsForBranchChange(tx, 51, "Moved branch");

  assert.equal(inventoryUpdates.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(itemUpdates.map((row) => row.data))), [
    { allocatedQuantity: { decrement: 2 } },
    { proposedQuantity: { decrement: 1 } },
  ]);
  assert.deepEqual(allocationUpdates.map((row) => row.data.status), ["RELEASED", "CANCELLED"]);
});

test("paid online revenue excludes orders without a successful payment", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile(
    path.join(directory, "../src/modules/reporting/repository/reporting-operations.repository.js"),
    "utf8",
  ));
  assert.match(source, /payments:\s*\{\s*some:\s*\{\s*status:\s*\{\s*in:\s*\["SUCCEEDED",\s*"PARTIALLY_REFUNDED"\]/);
});

test("transfer discrepancy persists the submitted missing quantity", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile(
    path.join(directory, "../src/modules/transfers/repository/transfer-workflow.repository.js"),
    "utf8",
  ));
  assert.match(source, /const missing = Number\(input\?\.missingQuantity \|\| 0\)/);
  assert.match(source, /\["PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "COMPLETED"\]/);
});

test("editing a shipping recipient does not mutate the customer master profile", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile(
    path.join(directory, "../src/modules/customer-care/repository/online-order.repository.js"),
    "utf8",
  ));
  assert.doesNotMatch(source, /tx\.user\.update/);
  assert.doesNotMatch(source, /tx\.profile\.(update|create)/);
  assert.match(source, /releaseOrderAllocationsForBranchChange/);
});

test("after-sales only exposes and accepts orders with collected payment", async () => {
  const [creationSource, querySource, walkInSource] = await Promise.all([
    "after-sales-creation.service.js",
    "after-sales-query.service.js",
    "after-sales-walk-in.service.js",
  ].map((file) => import("node:fs/promises").then((fs) => fs.readFile(
    path.join(directory, `../src/modules/after-sales/service/${file}`),
    "utf8",
  ))));
  assert.doesNotMatch(creationSource, /paymentMethod !== "COD"/);
  assert.match(creationSource, /ORDER_NOT_PAID/);
  assert.match(querySource, /payments:\s*\{\s*some:/);
  assert.match(walkInSource, /payments:\s*\{\s*some:/);
  assert.doesNotMatch(walkInSource, /OR:\s*\[\{\s*paymentMethod:\s*"COD"/);
});

test("migration settles historical delivered COD payments", async () => {
  const sql = await import("node:fs/promises").then((fs) => fs.readFile(
    path.join(directory, "../prisma/migrations/20260806100000_settle_delivered_cod_payments/migration.sql"),
    "utf8",
  ));
  assert.match(sql, /p\."status" IN \('PENDING', 'PROCESSING'\)/);
  assert.match(sql, /o\."status" = 'DELIVERED'/);
  assert.match(sql, /"status" = 'SUCCEEDED'/);
});
