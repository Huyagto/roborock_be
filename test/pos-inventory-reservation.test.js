import assert from "node:assert/strict";
import test from "node:test";
import {
  consumePosInventory,
  releasePosInventory,
  reservePosInventory,
} from "../src/modules/inventory/repository/inventory-reservation.repository.js";

function createInventoryTx({ availableQuantity = 10, reservedQuantity = 0 } = {}) {
  const inventory = {
    id: 1,
    warehouseId: 11,
    productId: 101,
    availableQuantity,
    reservedQuantity,
  };

  return {
    state: inventory,
    warehouse: {
      findFirst: async () => ({ id: 11, branchId: 1, name: "Kho chi nhánh" }),
    },
    inventory: {
      findUnique: async () => ({ ...inventory }),
      updateMany: async ({ where, data }) => {
        const availableMatches = !where.availableQuantity
          || inventory.availableQuantity >= Number(where.availableQuantity.gte);
        const reservedMatches = typeof where.reservedQuantity === "number"
          ? inventory.reservedQuantity === where.reservedQuantity
          : !where.reservedQuantity || inventory.reservedQuantity >= Number(where.reservedQuantity.gte);
        if (where.id !== inventory.id || !availableMatches || !reservedMatches) return { count: 0 };
        if (data.availableQuantity?.decrement) inventory.availableQuantity -= data.availableQuantity.decrement;
        if (data.reservedQuantity?.increment) inventory.reservedQuantity += data.reservedQuantity.increment;
        if (data.reservedQuantity?.decrement) inventory.reservedQuantity -= data.reservedQuantity.decrement;
        return { count: 1 };
      },
    },
  };
}

const items = [{ productId: 101, quantity: 3 }];

test("paid POS reserves sellable stock and warehouse dispatch consumes that reservation", async () => {
  const tx = createInventoryTx();
  await reservePosInventory(tx, { branchId: 1, items });
  assert.deepEqual(tx.state, {
    id: 1,
    warehouseId: 11,
    productId: 101,
    availableQuantity: 10,
    reservedQuantity: 3,
  });
  assert.equal(tx.state.availableQuantity - tx.state.reservedQuantity, 7);

  await consumePosInventory(tx, { branchId: 1, items });
  assert.equal(tx.state.availableQuantity, 7);
  assert.equal(tx.state.reservedQuantity, 0);
});

test("reservation rejects a quantity above available minus reserved without changing stock", async () => {
  const tx = createInventoryTx({ availableQuantity: 10, reservedQuantity: 3 });
  await assert.rejects(
    reservePosInventory(tx, { branchId: 1, items: [{ productId: 101, quantity: 8 }] }),
    (error) => error?.code === "INSUFFICIENT_INVENTORY",
  );
  assert.equal(tx.state.availableQuantity, 10);
  assert.equal(tx.state.reservedQuantity, 3);
});

test("reservation rejects corrupted negative reserved stock instead of increasing sellable stock", async () => {
  const tx = createInventoryTx({ availableQuantity: 28, reservedQuantity: -2 });
  await assert.rejects(
    reservePosInventory(tx, { branchId: 1, items: [{ productId: 101, quantity: 30 }] }),
    (error) => error?.code === "INVALID_INVENTORY_RESERVATION",
  );
  assert.equal(tx.state.availableQuantity, 28);
  assert.equal(tx.state.reservedQuantity, -2);
});

test("cancelling a paid POS releases only reserved stock", async () => {
  const tx = createInventoryTx({ availableQuantity: 10, reservedQuantity: 3 });
  await releasePosInventory(tx, { branchId: 1, items });
  assert.equal(tx.state.availableQuantity, 10);
  assert.equal(tx.state.reservedQuantity, 0);
});

test("a consumed reservation cannot be consumed twice", async () => {
  const tx = createInventoryTx({ availableQuantity: 10, reservedQuantity: 3 });
  await consumePosInventory(tx, { branchId: 1, items });
  await assert.rejects(
    consumePosInventory(tx, { branchId: 1, items }),
    (error) => error?.code === "INVALID_POS_RESERVATION",
  );
  assert.equal(tx.state.availableQuantity, 7);
  assert.equal(tx.state.reservedQuantity, 0);
});
