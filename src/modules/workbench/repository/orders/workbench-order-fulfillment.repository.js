

async function settleOrderAllocations(tx, orderId, mode, reason) {
  const allocations = await tx.inventoryAllocation.findMany({ where: { status: "CONFIRMED", orderItem: { orderId: Number(orderId) } } });
  for (const allocation of allocations) {
    const inventoryChanged = await tx.inventory.updateMany({ where: { warehouseId: allocation.warehouseId, productId: allocation.productId, reservedQuantity: { gte: allocation.quantity } }, data: { reservedQuantity: { decrement: allocation.quantity } } });
    const itemChanged = await tx.orderItem.updateMany({ where: { id: allocation.orderItemId, allocatedQuantity: { gte: allocation.quantity } }, data: { allocatedQuantity: { decrement: allocation.quantity } } });
    if (inventoryChanged.count !== 1 || itemChanged.count !== 1) {
      throw { status: 409, code: "INVALID_INVENTORY_RESERVATION", message: "Online order reservation is missing or has already been processed" };
    }
    await tx.inventoryAllocation.update({ where: { id: allocation.id }, data: mode === "CONSUME" ? { status: "CONSUMED", consumedAt: new Date(), releaseReason: reason } : { status: "RELEASED", releasedAt: new Date(), releaseReason: reason } });
  }
}

async function assignAvailableSerials(tx, { branchId, items, orderType }) {
  for (const item of items) {
    const serials = await tx.productSerial.findMany({ where: { productId: item.productId, orderItemId: null, posOrderItemId: null, receiptItem: { receipt: { warehouse: { branchId: Number(branchId) } } } }, orderBy: { createdAt: "asc" }, take: Number(item.quantity) });
    if (!serials.length) continue;
    await tx.productSerial.updateMany({ where: { id: { in: serials.map((serial) => serial.id) } }, data: orderType === "ONLINE" ? { orderItemId: item.id } : { posOrderItemId: item.id } });
  }
}

export { assignAvailableSerials, settleOrderAllocations };
