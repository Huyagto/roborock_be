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

async function assertBranchInventoryAvailable(tx, branchId, items) {
  for (const item of items) {
    const inventory = await tx.inventory.aggregate({
      where: {
        warehouse: { branchId: Number(branchId) },
        productId: Number(item.productId),
      },
      _sum: { availableQuantity: true },
    });
    const availableQuantity = inventory._sum.availableQuantity || 0;
    if (availableQuantity < Number(item.quantity)) {
      throw {
        status: 400,
        message: "Insufficient branch inventory",
        code: "INSUFFICIENT_INVENTORY",
      };
    }
  }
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
  applyBranchInventoryConsumption,
  assertBranchInventoryAvailable,
  notifyRole,
  notifyUsers,
  planBranchInventoryConsumption,
};
