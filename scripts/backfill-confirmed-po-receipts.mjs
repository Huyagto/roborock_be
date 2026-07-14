import prisma from "../src/config/prisma.js";

const orders = await prisma.purchaseOrder.findMany({
  where: { status: { in: ["SUPPLIER_CONFIRMED", "DELAYED"] }, receipts: { none: { status: { notIn: ["REJECTED", "CANCELLED"] } } } },
  include: { items: true, warehouse: { include: { branch: true } } },
});

for (const order of orders) {
  await prisma.$transaction(async (tx) => {
    const activeReceipt = await tx.importReceipt.findFirst({ where: { purchaseOrderId: order.id, status: { notIn: ["REJECTED", "CANCELLED"] } } });
    if (activeReceipt) return;
    const items = order.items.map((item) => ({ ...item, pending: Math.max(0, Number(item.orderedQuantity) - Number(item.receivedQuantity)) })).filter((item) => item.pending > 0);
    if (!items.length) return;
    const receipt = await tx.importReceipt.create({ data: { receiptCode: `GR-PO-${order.id}-${Date.now()}`, warehouseId: order.warehouseId, supplierId: order.supplierId, purchaseOrderId: order.id, createdBy: order.orderedBy, status: "DRAFT", note: `Phiếu nhận tự động từ ${order.code} sau khi nhà cung cấp xác nhận`, items: { create: items.map((item) => ({ productId: item.productId, quantity: item.pending, acceptedQuantity: item.pending, rejectedQuantity: 0, importPrice: item.unitPrice, landedUnitCost: item.unitPrice })) } } });
    await tx.procurementRequest.update({ where: { id: order.procurementRequestId }, data: { status: "WAITING_WAREHOUSE_RECEIPT" } });
    const users = await tx.user.findMany({ where: { status: "ACTIVE", role: { name: "WAREHOUSE_STAFF" }, branchStaffs: { some: { branchId: order.warehouse.branchId } } }, select: { id: true } });
    if (users.length) await tx.notification.createMany({ data: users.map((user) => ({ userId: user.id, title: `PO ${order.code} chờ xác nhận nhập`, message: `Phiếu nhận #${receipt.id} đã được gửi tới ${order.warehouse.name}.`, entityType: "PURCHASE_ORDER", entityId: order.id, actionUrl: "/staff/warehouse-staff?section=workflowCenter&domain=purchaseOrders", metadata: { receiptId: receipt.id } })) });
    console.log(`Created receipt #${receipt.id} for ${order.code}`);
  });
}

await prisma.$disconnect();
