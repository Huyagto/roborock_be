import prisma from "../src/config/prisma.js";

const applyChanges = process.argv.includes("--apply");

function inventoryKey(warehouseId, productId) {
  return `${Number(warehouseId)}:${Number(productId)}`;
}

function addReservation(expected, warehouseId, productId, quantity) {
  const key = inventoryKey(warehouseId, productId);
  expected.set(key, (expected.get(key) || 0) + Number(quantity || 0));
}

try {
  const result = await prisma.$transaction(async (tx) => {
    const [warehouses, paidPosOrders, allocations, transferItems, inventories] = await Promise.all([
      tx.warehouse.findMany({
        where: { type: "BRANCH" },
        select: { id: true, branchId: true },
        orderBy: { id: "asc" },
      }),
      tx.posOrder.findMany({
        where: { status: "PAID" },
        select: { id: true, branchId: true, items: { select: { productId: true, quantity: true } } },
      }),
      tx.inventoryAllocation.findMany({
        where: { status: "CONFIRMED" },
        select: { warehouseId: true, productId: true, quantity: true },
      }),
      tx.transferRequestItem.findMany({
        where: { committedQuantity: { gt: 0 } },
        select: {
          productId: true,
          committedQuantity: true,
          request: { select: { fromWarehouseId: true } },
        },
      }),
      tx.inventory.findMany({
        select: {
          id: true,
          warehouseId: true,
          productId: true,
          availableQuantity: true,
          reservedQuantity: true,
        },
        orderBy: { id: "asc" },
      }),
    ]);

    const branchWarehouse = new Map();
    for (const warehouse of warehouses) {
      if (!branchWarehouse.has(warehouse.branchId)) branchWarehouse.set(warehouse.branchId, warehouse.id);
    }

    const expected = new Map();
    for (const order of paidPosOrders) {
      const warehouseId = branchWarehouse.get(order.branchId);
      if (!warehouseId) throw new Error(`Branch ${order.branchId} has no branch warehouse for paid POS ${order.id}`);
      for (const item of order.items) addReservation(expected, warehouseId, item.productId, item.quantity);
    }
    for (const allocation of allocations) {
      addReservation(expected, allocation.warehouseId, allocation.productId, allocation.quantity);
    }
    for (const item of transferItems) {
      addReservation(expected, item.request.fromWarehouseId, item.productId, item.committedQuantity);
    }

    const inventoryByKey = new Map(inventories.map((inventory) => [
      inventoryKey(inventory.warehouseId, inventory.productId),
      inventory,
    ]));
    for (const [key, quantity] of expected) {
      const inventory = inventoryByKey.get(key);
      if (!inventory) throw new Error(`Missing inventory row ${key} for ${quantity} active reservations`);
      if (quantity > Number(inventory.availableQuantity)) {
        throw new Error(`Active reservations ${quantity} exceed available stock ${inventory.availableQuantity} for inventory ${inventory.id}`);
      }
    }

    const changes = inventories
      .map((inventory) => ({
        ...inventory,
        expectedReservedQuantity: expected.get(inventoryKey(inventory.warehouseId, inventory.productId)) || 0,
      }))
      .filter((inventory) => Number(inventory.reservedQuantity) !== inventory.expectedReservedQuantity);

    if (applyChanges) {
      for (const inventory of changes) {
        const changed = await tx.inventory.updateMany({
          where: { id: inventory.id, reservedQuantity: inventory.reservedQuantity },
          data: { reservedQuantity: inventory.expectedReservedQuantity },
        });
        if (changed.count !== 1) throw new Error(`Inventory ${inventory.id} changed during reconciliation`);
      }
    }

    return changes;
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 30000 });

  console.log(`[inventory-reservation-reconcile] mode=${applyChanges ? "APPLY" : "DRY_RUN"} changes=${result.length}`);
  for (const item of result) {
    console.log(`[inventory-reservation-reconcile] inventory=${item.id} warehouse=${item.warehouseId} product=${item.productId} reserved=${item.reservedQuantity}->${item.expectedReservedQuantity}`);
  }
} finally {
  await prisma.$disconnect();
}
