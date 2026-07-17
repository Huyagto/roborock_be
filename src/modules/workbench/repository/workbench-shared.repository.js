import { BRANCH_SCOPED_NOTIFICATION_ROLES } from "@/modules/workbench/repository/workbench.repository.constants.js";

async function notifyUsers(tx, users, { title, message, entityType, entityId, actionUrl, metadata }) {
  const userIds = [...new Set((users || []).map((user) => Number(user.id)).filter(Boolean))];
  if (!userIds.length) return;

  await tx.notification.createMany({
    data: userIds.map((userId) => ({ userId, title, message, entityType, entityId, actionUrl, metadata })),
  });
}

async function notifyRole(tx, { roleName, branchId, title, message, entityType, entityId, actionUrl, metadata }) {
  const users = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: roleName },
      ...(branchId && BRANCH_SCOPED_NOTIFICATION_ROLES.has(roleName)
        ? { branchStaffs: { some: { branchId: Number(branchId) } } }
        : {}),
    },
    select: { id: true },
  });

  await notifyUsers(tx, users, { title, message, entityType, entityId, actionUrl, metadata });
}

function aggregateRequestedItems(items) {
  const quantities = new Map();
  for (const item of items || []) {
    const productId = Number(item.productId);
    const quantity = Number(item.quantity || 0);
    if (!productId || quantity <= 0) continue;
    quantities.set(productId, (quantities.get(productId) || 0) + quantity);
  }
  return [...quantities.entries()]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((left, right) => left.productId - right.productId);
}

async function getBranchWarehouse(tx, branchId) {
  const warehouse = await tx.warehouse.findFirst({
    where: { branchId: Number(branchId), type: "BRANCH" },
    select: { id: true, branchId: true, name: true },
    orderBy: { id: "asc" },
  });
  if (!warehouse) {
    throw {
      status: 409,
      message: "Branch warehouse is not configured",
      code: "BRANCH_WAREHOUSE_NOT_CONFIGURED",
    };
  }
  return warehouse;
}

async function mutatePosReservation(tx, { branchId, items, mode }) {
  const warehouse = await getBranchWarehouse(tx, branchId);
  const requestedItems = aggregateRequestedItems(items);
  const plan = [];

  for (const item of requestedItems) {
    const inventory = await tx.inventory.findUnique({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: warehouse.id,
          productId: item.productId,
        },
      },
      select: {
        id: true,
        warehouseId: true,
        productId: true,
        availableQuantity: true,
        reservedQuantity: true,
      },
    });

    const quantity = Number(item.quantity);
    if (!inventory) {
      throw { status: 400, message: "Insufficient sellable inventory", code: "INSUFFICIENT_INVENTORY" };
    }

    const availableQuantity = Number(inventory.availableQuantity || 0);
    const reservedQuantity = Number(inventory.reservedQuantity || 0);
    if (availableQuantity < 0 || reservedQuantity < 0 || reservedQuantity > availableQuantity) {
      throw {
        status: 409,
        message: "Inventory reservation data is inconsistent",
        code: "INVALID_INVENTORY_RESERVATION",
      };
    }

    let result;
    if (mode === "RESERVE") {
      result = await tx.inventory.updateMany({
        where: {
          id: inventory.id,
          reservedQuantity,
          availableQuantity: { gte: reservedQuantity + quantity },
        },
        data: { reservedQuantity: { increment: quantity } },
      });
    } else if (mode === "RELEASE") {
      result = await tx.inventory.updateMany({
        where: { id: inventory.id, reservedQuantity: { gte: quantity } },
        data: { reservedQuantity: { decrement: quantity } },
      });
    } else if (mode === "CONSUME") {
      result = await tx.inventory.updateMany({
        where: {
          id: inventory.id,
          availableQuantity: { gte: quantity },
          reservedQuantity: { gte: quantity },
        },
        data: {
          availableQuantity: { decrement: quantity },
          reservedQuantity: { decrement: quantity },
        },
      });
    } else {
      throw new Error(`Unsupported POS reservation mode: ${mode}`);
    }

    if (result.count !== 1) {
      throw {
        status: 409,
        message: mode === "RESERVE"
          ? "Insufficient sellable inventory; stock changed while processing"
          : "POS reservation is missing or has already been processed",
        code: mode === "RESERVE" ? "INSUFFICIENT_INVENTORY" : "INVALID_POS_RESERVATION",
      };
    }

    plan.push({
      inventoryId: inventory.id,
      warehouseId: inventory.warehouseId,
      productId: inventory.productId,
      quantity,
    });
  }

  return plan;
}

function reservePosInventory(tx, payload) {
  return mutatePosReservation(tx, { ...payload, mode: "RESERVE" });
}

function releasePosInventory(tx, payload) {
  return mutatePosReservation(tx, { ...payload, mode: "RELEASE" });
}

function consumePosInventory(tx, payload) {
  return mutatePosReservation(tx, { ...payload, mode: "CONSUME" });
}

async function planBranchInventoryConsumption(tx, { branchId, items }) {
  const requestedByProduct = new Map();

  for (const item of items || []) {
    const productId = Number(item.productId);
    const quantity = Number(item.quantity || 0);
    if (!productId || quantity <= 0) continue;
    requestedByProduct.set(
      productId,
      (requestedByProduct.get(productId) || 0) + quantity,
    );
  }

  const productIds = [...requestedByProduct.keys()];
  if (!productIds.length) return [];

  const inventories = await tx.inventory.findMany({
    where: {
      warehouse: { branchId: Number(branchId) },
      productId: { in: productIds },
      availableQuantity: { gt: 0 },
    },
    select: {
      id: true,
      warehouseId: true,
      productId: true,
      availableQuantity: true,
    },
    orderBy: [{ productId: "asc" }, { availableQuantity: "desc" }],
  });

  const inventoriesByProduct = new Map();
  for (const inventory of inventories) {
    const productId = Number(inventory.productId);
    if (!inventoriesByProduct.has(productId)) {
      inventoriesByProduct.set(productId, []);
    }
    inventoriesByProduct.get(productId).push({
      id: inventory.id,
      warehouseId: inventory.warehouseId,
      productId,
      availableQuantity: Number(inventory.availableQuantity || 0),
    });
  }

  const consumptionByInventory = new Map();

  for (const [productId, requestedQuantity] of requestedByProduct.entries()) {
    let remaining = Number(requestedQuantity);
    const productInventories = inventoriesByProduct.get(productId) || [];

    for (const inventory of productInventories) {
      if (remaining <= 0) break;
      if (inventory.availableQuantity <= 0) continue;

      const quantity = Math.min(remaining, inventory.availableQuantity);
      inventory.availableQuantity -= quantity;
      remaining -= quantity;

      const current = consumptionByInventory.get(inventory.id);
      if (current) {
        current.quantity += quantity;
      } else {
        consumptionByInventory.set(inventory.id, {
          inventoryId: inventory.id,
          warehouseId: inventory.warehouseId,
          productId,
          quantity,
        });
      }
    }

    if (remaining > 0) {
      throw {
        status: 400,
        message: "Insufficient branch inventory",
        code: "INSUFFICIENT_INVENTORY",
      };
    }
  }

  return [...consumptionByInventory.values()];
}

async function applyBranchInventoryConsumption(tx, {
  plan,
  type,
  actorId,
  posOrderId,
  onlineOrderId,
}) {
  if (!plan?.length) return;

  await Promise.all(
    plan.map((entry) => tx.inventory.update({
      where: { id: Number(entry.inventoryId) },
      data: { availableQuantity: { decrement: Number(entry.quantity) } },
    })),
  );

  await tx.inventoryTransaction.createMany({
    data: plan.map((entry) => ({
      warehouseId: Number(entry.warehouseId),
      productId: Number(entry.productId),
      type,
      quantity: Number(entry.quantity),
      posOrderId,
      onlineOrderId,
      createdBy: Number(actorId),
    })),
  });
}

export {
  aggregateRequestedItems,
  applyBranchInventoryConsumption,
  consumePosInventory,
  getBranchWarehouse,
  notifyRole,
  notifyUsers,
  planBranchInventoryConsumption,
  releasePosInventory,
  reservePosInventory,
};
