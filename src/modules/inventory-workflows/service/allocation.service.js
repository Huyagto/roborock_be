async function proposeCustomerOrderAllocations(tx, { warehouseId, productId, quantity, sourceType, sourceId }) {
  let remaining = Number(quantity);
  if (remaining <= 0) return remaining;
  const warehouse = await tx.warehouse.findUnique({ where: { id: Number(warehouseId) }, select: { branchId: true } });
  const rows = await tx.orderItem.findMany({ where: { productId: Number(productId), order: { branchId: warehouse.branchId, status: { in: ["PREPARING", "CONFIRMED", "PENDING_CONFIRMATION"] } } }, include: { order: { select: { id: true, customerId: true, status: true, createdAt: true } } } });
  const priority = { PREPARING: 0, CONFIRMED: 1, PENDING_CONFIRMATION: 2 };
  rows.sort((left, right) => (priority[left.order.status] - priority[right.order.status]) || (new Date(left.order.createdAt) - new Date(right.order.createdAt)));
  for (const row of rows) {
    if (remaining <= 0) break;
    const allocated = Math.min(remaining, Math.max(0, row.quantity - row.proposedQuantity));
    if (!allocated) continue;
    await tx.inventoryAllocation.upsert({ where: { uq_allocation_source_order_item: { sourceType, sourceId: Number(sourceId), orderItemId: row.id } }, update: { quantity: { increment: allocated } }, create: { warehouseId: Number(warehouseId), productId: Number(productId), orderItemId: row.id, sourceType, sourceId: Number(sourceId), quantity: allocated } });
    await tx.orderItem.update({ where: { id: row.id }, data: { proposedQuantity: { increment: allocated } } });
    await tx.notification.create({ data: { userId: row.order.customerId, title: `Hàng đã có nguồn cho đơn #${row.order.id}`, message: `${allocated} sản phẩm trong đơn đang chờ Warehouse xử lý.` } });
    remaining -= allocated;
  }
  return remaining;
}
export { proposeCustomerOrderAllocations };
