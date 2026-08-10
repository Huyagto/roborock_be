import assert from "node:assert/strict";
import test from "node:test";

import { assignSelectedSerials } from "../src/modules/inventory/repository/inventory-order-allocation.repository.js";

test("warehouse dispatch attaches an existing posted device code only after confirmation", async () => {
  const updates = [];
  const tx = {
    productSerial: {
      findMany: async (query) => {
        assert.deepEqual(query.where.serialNumber.in, ["RR-001"]);
        return [{
          id: 10,
          serialNumber: "RR-001",
          productId: 8,
          orderItemId: null,
          posOrderItemId: null,
          receiptItem: {
            receipt: {
              status: "POSTED",
              warehouse: { branchId: 3 },
            },
          },
        }];
      },
      createMany: async () => {
        throw new Error("must not create an existing device code");
      },
      updateMany: async (query) => {
        updates.push(query);
        return { count: 1 };
      },
    },
  };

  await assignSelectedSerials(tx, {
    branchId: 3,
    orderType: "ONLINE",
    items: [{ id: 21, productId: 8, quantity: 1 }],
    selectedItems: [{ itemId: 21, serialNumbers: ["RR-001"] }],
  });

  assert.deepEqual(updates[0].data, { orderItemId: 21 });
});

test("warehouse dispatch creates and attaches confirmed temporary device codes", async () => {
  const creates = [];
  const tx = {
    productSerial: {
      findMany: async () => [],
      createMany: async (query) => {
        creates.push(query);
        return { count: query.data.length };
      },
      updateMany: async () => {
        throw new Error("must not update a new device code");
      },
    },
  };

  await assignSelectedSerials(tx, {
    branchId: 3,
    orderType: "POS",
    items: [{ id: 31, productId: 8, quantity: 2 }],
    selectedItems: [{
      itemId: 31,
      serialNumbers: ["DEV-POS-000031-01", "SERIAL-WAREHOUSE-02"],
    }],
  });

  assert.deepEqual(creates[0].data, [
    { serialNumber: "DEV-POS-000031-01", productId: 8, posOrderItemId: 31 },
    { serialNumber: "SERIAL-WAREHOUSE-02", productId: 8, posOrderItemId: 31 },
  ]);
});

test("warehouse dispatch rejects an existing code from another branch", async () => {
  const tx = {
    productSerial: {
      findMany: async () => [{
        id: 10,
        serialNumber: "RR-001",
        productId: 8,
        orderItemId: null,
        posOrderItemId: null,
        receiptItem: {
          receipt: {
            status: "POSTED",
            warehouse: { branchId: 9 },
          },
        },
      }],
      createMany: async () => {
        throw new Error("must not create");
      },
      updateMany: async () => {
        throw new Error("must not update");
      },
    },
  };

  await assert.rejects(
    () => assignSelectedSerials(tx, {
      branchId: 3,
      orderType: "ONLINE",
      items: [{ id: 21, productId: 8, quantity: 1 }],
      selectedItems: [{ itemId: 21, serialNumbers: ["RR-001"] }],
    }),
    (error) => error.code === "DEVICE_CODE_NOT_AVAILABLE",
  );
});