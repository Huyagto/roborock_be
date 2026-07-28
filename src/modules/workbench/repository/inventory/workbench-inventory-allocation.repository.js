import prisma from "@/config/prisma.js";

async function listInventoryAllocations({ branchIds, status = "PROPOSED" }) {
  return prisma.inventoryAllocation.findMany({
    where: { status, ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}) },
    include: { warehouse: { include: { branch: true } }, product: true, orderItem: { include: { order: { include: { customer: { select: { id: true, fullName: true } } } } } } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
}

async function actOnInventoryAllocation({ id, actorId, action, note, branchIds }) {
  return prisma.$transaction(async (tx) => {
    const allocation = await tx.inventoryAllocation.findFirst({ where: { id: Number(id), status: "PROPOSED", ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}) } });
    if (!allocation) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Proposed allocation not found" };
    if (action === "CONFIRM") {
      const inventory = await tx.inventory.findUnique({ where: { uq_inventories_wh_prod: { warehouseId: allocation.warehouseId, productId: allocation.productId } } });
      const availableQuantity = Number(inventory?.availableQuantity || 0);
      const reservedQuantity = Number(inventory?.reservedQuantity || 0);
      if (!inventory || availableQuantity < 0 || reservedQuantity < 0 || reservedQuantity > availableQuantity) {
        throw { status: 409, code: "INVALID_INVENTORY_RESERVATION", message: "Inventory reservation data is inconsistent" };
      }
      const reserved = await tx.inventory.updateMany({
        where: { id: inventory.id, reservedQuantity, availableQuantity: { gte: reservedQuantity + Number(allocation.quantity) } },
        data: { reservedQuantity: { increment: allocation.quantity } },
      });
      if (reserved.count !== 1) throw { status: 409, code: "INSUFFICIENT_INVENTORY", message: "Inventory changed while confirming allocation" };
      await tx.orderItem.update({ where: { id: allocation.orderItemId }, data: { proposedQuantity: { decrement: allocation.quantity }, allocatedQuantity: { increment: allocation.quantity } } });
      return tx.inventoryAllocation.update({ where: { id: allocation.id }, data: { status: "CONFIRMED", confirmedBy: Number(actorId), confirmedAt: new Date(), note } });
    }
    await tx.orderItem.update({ where: { id: allocation.orderItemId }, data: { proposedQuantity: { decrement: allocation.quantity } } });
    return tx.inventoryAllocation.update({ where: { id: allocation.id }, data: { status: "CANCELLED", cancelledBy: Number(actorId), cancelledAt: new Date(), note } });
  });
}

export {
  actOnInventoryAllocation,
  listInventoryAllocations,
};
