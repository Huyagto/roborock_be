import prisma from "@/config/prisma.js";
import purchaseOrderWorkflow from "../domain/purchase-order.workflow.js";
import { proposeCustomerOrderAllocations } from "@/modules/inventory-workflows/service/allocation.service.js";

const include = { supplier: true, warehouse: { include: { branch: true } }, items: { include: { product: true } }, receipts: { include: { items: true, evidence: true } } };
async function actorScope(userId) {
  const user = await prisma.user.findUnique({ where: { id: Number(userId) }, select: { role: { select: { name: true } }, branchStaffs: { select: { branchId: true } }, managedBranches: { select: { id: true } } } });
  if (!user) throw { status: 401, message: "Unauthorized" };
  const global = ["SYSTEM_ADMIN", "OPERATIONS_MANAGER", "BOD"].includes(user.role.name);
  return { role: user.role.name, branchIds: global ? null : [...new Set([...user.branchStaffs.map((row) => row.branchId), ...user.managedBranches.map((row) => row.id)])] };
}
async function role(userId) { return (await actorScope(userId)).role; }
async function list(userId, query = {}) { const scope = await actorScope(userId); return prisma.purchaseOrder.findMany({ where: { ...(query.status ? { status: query.status } : {}), ...(scope.branchIds ? { warehouse: { branchId: { in: scope.branchIds } } } : {}) }, include, orderBy: { createdAt: "desc" }, take: Number(query.limit) || 100 }); }
async function get(userId, id) { const scope = await actorScope(userId); const po = await prisma.purchaseOrder.findFirst({ where: { id: Number(id), ...(scope.branchIds ? { warehouse: { branchId: { in: scope.branchIds } } } : {}) }, include }); if (!po) throw { status: 404, message: "Purchase order not found" }; return po; }

async function action(userId, id, name, payload) { const userRole = await role(userId); const po = await get(userId, id); const nextStatus = purchaseOrderWorkflow.resolve(name, po.status, userRole); return prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: nextStatus, supplierOrderCode: payload.supplierOrderCode, expectedAt: payload.expectedAt, note: payload.note, orderedAt: name === "send" ? new Date() : undefined, confirmedAt: name === "confirm" ? new Date() : undefined, closedAt: name === "close" ? new Date() : undefined }, include }); }

async function createReceipt(userId, id, payload, key) {
  if (await role(userId) !== "WAREHOUSE_STAFF") throw { status: 403, message: "Only warehouse can receive supplier goods" };
  const po = await get(userId, id);
  if (!["SUPPLIER_CONFIRMED", "PARTIALLY_RECEIVED", "DELAYED"].includes(po.status)) throw { status: 400, message: "PO is not receivable" };
  const receiptCode = String(key || `GR-${po.id}-${Date.now()}`).slice(0, 120);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.importReceipt.findUnique({ where: { receiptCode }, include: { items: true } });
    if (existing) return existing;
    for (const item of payload.items) {
      const line = po.items.find((row) => row.productId === Number(item.productId));
      if (!line || item.acceptedQuantity + item.rejectedQuantity > item.receivedQuantity) throw { status: 400, message: "Invalid receipt quantities" };
      const pending = await tx.importReceiptItem.aggregate({ where: { productId: Number(item.productId), receipt: { purchaseOrderId: po.id, status: { in: ["DRAFT", "COUNTED", "QC_PENDING"] } } }, _sum: { acceptedQuantity: true } });
      const availableToReceive = Number(line.orderedQuantity) - Number(line.receivedQuantity) - Number(pending._sum.acceptedQuantity || 0);
      if (Number(item.acceptedQuantity) > availableToReceive) throw { status: 409, code: "PO_RECEIPT_QUANTITY_EXCEEDED", message: "Accepted quantity exceeds the remaining purchase-order quantity" };
    }
    const serials = payload.items.flatMap((item) => item.serialNumbers || []);
    if (new Set(serials).size !== serials.length) throw { status: 409, code: "DUPLICATE_SERIAL", message: "Receipt contains duplicate serial numbers" };
    if (serials.length && await tx.productSerial.findFirst({ where: { serialNumber: { in: serials } } })) throw { status: 409, code: "SERIAL_ALREADY_EXISTS", message: "One or more serial numbers already exist" };
    const totalAccepted = payload.items.reduce((sum, item) => sum + item.acceptedQuantity, 0);
    const extraUnitCost = totalAccepted ? (Number(payload.shippingCost || 0) + Number(payload.otherCost || 0)) / totalAccepted : 0;
    return tx.importReceipt.create({ data: {
      receiptCode, warehouseId: po.warehouseId, supplierId: po.supplierId, purchaseOrderId: po.id, createdBy: Number(userId), status: "DRAFT", note: payload.note,
      supplierInvoiceNumber: payload.supplierInvoiceNumber, supplierInvoiceDate: payload.supplierInvoiceDate, shippingCost: payload.shippingCost, otherCost: payload.otherCost,
      items: { create: payload.items.map((item) => ({ productId: item.productId, quantity: item.receivedQuantity, acceptedQuantity: item.acceptedQuantity, rejectedQuantity: item.rejectedQuantity, importPrice: item.importPrice, landedUnitCost: Number(item.importPrice) + extraUnitCost, lotNumber: item.lotNumber, serialNumbers: item.serialNumbers, serials: { create: (item.serialNumbers || []).map((serialNumber) => ({ serialNumber, productId: item.productId })) } })) },
    }, include: { items: true } });
  }, { isolationLevel: "Serializable" });
}

async function allocateToShortages(tx, receipt, item, acceptedQuantity, actorId) {
  let remaining = acceptedQuantity;
  if (remaining <= 0) return remaining;
  const shortageItems = await tx.stockShortageItem.findMany({
    where: {
      productId: item.productId,
      request: { warehouseId: receipt.warehouseId, status: { in: ["OPS_REVIEWING", "SOURCING", "PARTIALLY_FULFILLED"] } },
    },
    include: { request: true },
    orderBy: [{ request: { priority: "desc" } }, { request: { createdAt: "asc" } }],
  });
  for (const shortageItem of shortageItems) {
    if (remaining <= 0) break;
    const target = Number(shortageItem.approvedQuantity || shortageItem.requestedQuantity);
    const missing = Math.max(0, target - shortageItem.receivedQuantity);
    const allocated = Math.min(remaining, missing);
    if (!allocated) continue;
    await tx.stockShortageItem.update({ where: { id: shortageItem.id }, data: { receivedQuantity: { increment: allocated }, allocatedQuantity: { increment: allocated } } });
    remaining -= allocated;
    const requestItems = await tx.stockShortageItem.findMany({ where: { shortageRequestId: shortageItem.shortageRequestId } });
    const complete = requestItems.every((row) => row.id === shortageItem.id ? row.receivedQuantity + allocated >= Number(row.approvedQuantity || row.requestedQuantity) : row.receivedQuantity >= Number(row.approvedQuantity || row.requestedQuantity));
    const nextStatus = complete ? "FULFILLED" : "PARTIALLY_FULFILLED";
    if (shortageItem.request.status !== nextStatus) {
      await tx.stockShortageRequest.update({ where: { id: shortageItem.shortageRequestId }, data: { status: nextStatus, version: { increment: 1 } } });
      await tx.stockShortageHistory.create({ data: { shortageRequestId: shortageItem.shortageRequestId, fromStatus: shortageItem.request.status, toStatus: nextStatus, changedBy: actorId, note: `Allocated ${allocated} unit(s) from goods receipt ${receipt.receiptCode}` } });
    }
    if (complete) await tx.inventoryAlert.updateMany({ where: { shortageRequestId: shortageItem.shortageRequestId, status: { not: "RESOLVED" } }, data: { status: "RESOLVED", resolvedAt: new Date() } });
  }
  return remaining;
}

async function receiptAction(userId, poId, receiptId, name) {
  if (await role(userId) !== "WAREHOUSE_STAFF") throw { status: 403, message: "Only warehouse can process receipts" };
  await get(userId, poId);
  const receipt = await prisma.importReceipt.findFirst({ where: { id: Number(receiptId), purchaseOrderId: Number(poId) }, include: { items: true } });
  if (!receipt) throw { status: 404, message: "Goods receipt not found" };
  const transitions = { count: ["DRAFT", "COUNTED"], submitQc: ["COUNTED", "QC_PENDING"], reject: ["QC_PENDING", "REJECTED"], cancel: ["DRAFT", "CANCELLED"] };
  if (name !== "post") { const transition = transitions[name]; if (!transition || receipt.status !== transition[0]) throw { status: 400, message: "Invalid goods receipt transition" }; return prisma.importReceipt.update({ where: { id: receipt.id }, data: { status: transition[1], receivedAt: name === "count" ? new Date() : undefined }, include: { items: true } }); }
  if (receipt.status !== "QC_PENDING") throw { status: 400, message: "Receipt must pass counting and QC before posting" };
  return prisma.$transaction(async (tx) => {
    const locked = await tx.importReceipt.updateMany({ where: { id: receipt.id, status: "QC_PENDING" }, data: { status: "POSTED", postedAt: new Date() } });
    if (locked.count !== 1) return tx.importReceipt.findUnique({ where: { id: receipt.id }, include: { items: true } });
    for (const item of receipt.items) {
      const accepted = Number(item.acceptedQuantity || 0);
      await tx.purchaseOrderItem.update({ where: { uq_purchase_order_product: { purchaseOrderId: Number(poId), productId: item.productId } }, data: { receivedQuantity: { increment: accepted }, rejectedQuantity: { increment: item.rejectedQuantity } } });
      await tx.inventory.upsert({ where: { uq_inventories_wh_prod: { warehouseId: receipt.warehouseId, productId: item.productId } }, update: { availableQuantity: { increment: accepted } }, create: { warehouseId: receipt.warehouseId, productId: item.productId, availableQuantity: accepted } });
      if (accepted) await tx.inventoryTransaction.create({ data: { warehouseId: receipt.warehouseId, productId: item.productId, type: "GOODS_RECEIPT", quantity: accepted, importReceiptId: receipt.id, createdBy: Number(userId) } });
      const remainingAfterOrders = await proposeCustomerOrderAllocations(tx, { warehouseId: receipt.warehouseId, productId: item.productId, quantity: accepted, sourceType: "GOODS_RECEIPT", sourceId: receipt.id });
      await allocateToShortages(tx, receipt, item, remainingAfterOrders, Number(userId));
    }
    const lines = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: Number(poId) } });
    await tx.purchaseOrder.update({ where: { id: Number(poId) }, data: { status: lines.every((line) => line.receivedQuantity >= line.orderedQuantity) ? "FULLY_RECEIVED" : "PARTIALLY_RECEIVED" } });
    return tx.importReceipt.findUnique({ where: { id: receipt.id }, include: { items: true } });
  });
}
async function addReceiptEvidence(userId, poId, receiptId, payload) { await get(userId, poId); const receipt = await prisma.importReceipt.findFirst({ where: { id: Number(receiptId), purchaseOrderId: Number(poId) } }); if (!receipt) throw { status: 404, message: "Goods receipt not found" }; return prisma.importReceiptEvidence.create({ data: { receiptId: receipt.id, type: payload.type, url: payload.url, uploadedBy: Number(userId) } }); }
export { action, addReceiptEvidence, createReceipt, get, list, receiptAction };
