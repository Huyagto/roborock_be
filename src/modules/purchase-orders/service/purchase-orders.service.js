import prisma from "@/config/prisma.js";
import purchaseOrderWorkflow from "../domain/purchase-order.workflow.js";
import { proposeCustomerOrderAllocations } from "@/modules/inventory-workflows/service/allocation.service.js";
import { getBranchActorScope as actorScope } from "@/shared/auth/branch-actor-scope.service.js";

const include = { supplier: true, warehouse: { include: { branch: true } }, items: { include: { product: true } }, receipts: { include: { items: true, evidence: true, assignedWarehouseStaff: { select: { id: true, fullName: true, email: true } }, assignedBySupervisor: { select: { id: true, fullName: true } } } } };
const listSelect = {
  id: true,
  code: true,
  status: true,
  supplierOrderCode: true,
  expectedAt: true,
  note: true,
  createdAt: true,
  updatedAt: true,
  supplier: { select: { id: true, name: true } },
  warehouse: {
    select: {
      id: true,
      name: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
    },
  },
};

function listReceiptSelect(userId, warehouseStaffOnly, includeItems) {
  return {
    where: warehouseStaffOnly ? { assignedWarehouseStaffId: Number(userId) } : undefined,
    select: {
      id: true,
      receiptCode: true,
      status: true,
      note: true,
      assignedWarehouseStaffId: true,
      assignedWarehouseStaff: { select: { id: true, fullName: true } },
      evidence: {
        select: {
          id: true,
          type: true,
          url: true,
          uploadedBy: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      },
      ...(includeItems ? { items: {
        select: {
          id: true,
          productId: true,
          quantity: true,
          acceptedQuantity: true,
          rejectedQuantity: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      } } : {}),
    },
  };
}
const PURCHASE_ORDER_TRANSACTION_OPTIONS = {
  isolationLevel: "Serializable",
  maxWait: 10000,
  timeout: 30000,
};
const PURCHASE_ORDER_TRANSACTION_RETRY_LIMIT = 3;

async function runRetryablePurchaseOrderTransaction(work) {
  for (let attempt = 1; attempt <= PURCHASE_ORDER_TRANSACTION_RETRY_LIMIT; attempt += 1) {
    try {
      return await prisma.$transaction(work, PURCHASE_ORDER_TRANSACTION_OPTIONS);
    } catch (error) {
      if (error?.code !== "P2034" || attempt === PURCHASE_ORDER_TRANSACTION_RETRY_LIMIT) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 25));
    }
  }
}
async function role(userId) { return (await actorScope(userId)).role; }
async function list(userId, query = {}) {
  const scope = await actorScope(userId);
  const warehouseStaffOnly = scope.role === "WAREHOUSE_STAFF";
  return prisma.purchaseOrder.findMany({
    where: {
      ...(query.status ? { status: query.status } : {}),
      ...(scope.branchIds ? { warehouse: { branchId: { in: scope.branchIds } } } : {}),
      ...(warehouseStaffOnly ? { receipts: { some: { assignedWarehouseStaffId: Number(userId) } } } : {}),
    },
    select: {
      ...listSelect,
      ...(query.receiptItems ? { items: {
        select: {
          id: true,
          productId: true,
          orderedQuantity: true,
          receivedQuantity: true,
          rejectedQuantity: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      } } : {}),
      receipts: listReceiptSelect(userId, warehouseStaffOnly, query.receiptItems),
    },
    orderBy: { createdAt: "desc" },
    take: Number(query.limit) || 100,
  });
}
async function get(userId, id) { const scope = await actorScope(userId); const po = await prisma.purchaseOrder.findFirst({ where: { id: Number(id), ...(scope.branchIds ? { warehouse: { branchId: { in: scope.branchIds } } } : {}) }, include }); if (!po) throw { status: 404, message: "Purchase order not found" }; if (scope.role !== "WAREHOUSE_STAFF") return po; const receipts = po.receipts.filter((receipt) => Number(receipt.assignedWarehouseStaffId) === Number(userId)); if (!receipts.length) throw { status: 403, code: "GOODS_RECEIPT_ASSIGNEE_MISMATCH", message: "This supplier receipt is not assigned to you" }; return { ...po, receipts }; }

async function receiptReceiverOptions(userId, poId, receiptId) {
  const scope = await actorScope(userId);
  if (scope.role !== "STORE_SUPERVISOR") throw { status: 403, code: "PERMISSION_DENIED", message: "Only the receiving branch supervisor can assign supplier receipts" };
  const po = await prisma.purchaseOrder.findFirst({ where: { id: Number(poId), receipts: { some: { id: Number(receiptId) } } }, include: { warehouse: true } });
  if (!po) throw { status: 404, message: "Goods receipt not found" };
  if (scope.branchIds && !scope.branchIds.includes(Number(po.warehouse.branchId))) throw { status: 403, code: "PERMISSION_DENIED", message: "Receipt belongs to another branch" };
  return prisma.user.findMany({ where: { status: "ACTIVE", role: { name: "WAREHOUSE_STAFF" }, branchStaffs: { some: { branchId: po.warehouse.branchId } } }, select: { id: true, fullName: true, email: true, status: true, profiles: { select: { phone: true }, orderBy: { isDefault: "desc" }, take: 1 } }, orderBy: { fullName: "asc" } });
}

async function assignReceiptReceiver(userId, poId, receiptId, warehouseStaffId) {
  const scope = await actorScope(userId);
  if (scope.role !== "STORE_SUPERVISOR") throw { status: 403, code: "PERMISSION_DENIED", message: "Only the receiving branch supervisor can assign supplier receipts" };
  return runRetryablePurchaseOrderTransaction(async (tx) => {
    const receipt = await tx.importReceipt.findFirst({ where: { id: Number(receiptId), purchaseOrderId: Number(poId) }, include: { warehouse: { include: { branch: true } }, purchaseOrder: true, assignedWarehouseStaff: { select: { id: true } } } });
    if (!receipt) throw { status: 404, message: "Goods receipt not found" };
    if (scope.branchIds && !scope.branchIds.includes(Number(receipt.warehouse.branchId))) throw { status: 403, code: "PERMISSION_DENIED", message: "Receipt belongs to another branch" };
    if (!["DRAFT", "COUNTED"].includes(receipt.status)) throw { status: 409, code: "INVALID_GOODS_RECEIPT_STATE", message: "Receipt can no longer be assigned" };
    const staff = await tx.user.findFirst({ where: { id: Number(warehouseStaffId), status: "ACTIVE", role: { name: "WAREHOUSE_STAFF" }, branchStaffs: { some: { branchId: receipt.warehouse.branchId } } }, select: { id: true, fullName: true, email: true } });
    if (!staff) throw { status: 400, code: "INVALID_RECEIVING_WAREHOUSE_STAFF", message: "Warehouse staff must be active and belong to the receiving branch" };
    if (Number(receipt.assignedWarehouseStaff?.id) === staff.id) {
      return tx.importReceipt.findUnique({ where: { id: receipt.id }, include: { items: true, assignedWarehouseStaff: true, assignedBySupervisor: true } });
    }
    const assignedAt = new Date();
    const updated = await tx.importReceipt.update({ where: { id: receipt.id }, data: { assignedWarehouseStaffId: staff.id, assignedBySupervisorId: Number(userId), assignedAt }, include: { items: true, assignedWarehouseStaff: true, assignedBySupervisor: true } });
    await tx.notification.create({ data: { userId: staff.id, title: `Bạn được phân công nhận ${receipt.purchaseOrder?.code || `phiếu #${receipt.id}`}`, message: `Bạn được phân công nhận và kiểm tra lô hàng nhà cung cấp tại ${receipt.warehouse.name}.`, entityType: "PURCHASE_ORDER", entityId: Number(poId), actionUrl: "/staff/warehouse-staff?section=outboundQueue", metadata: { receiptId: receipt.id } } });
    await tx.auditLog.create({ data: { userId: Number(userId), module: "goods_receipt", action: receipt.assignedWarehouseStaff ? "goods_receipt.receiver_reassigned" : "goods_receipt.assign_receiver", description: `Assigned goods receipt #${receipt.id} to user #${staff.id}`, oldValue: { assignedWarehouseStaffId: receipt.assignedWarehouseStaff?.id || null }, newValue: { assignedWarehouseStaffId: staff.id, assignedBySupervisorId: Number(userId), assignedAt } } });
    return updated;
  });
}

async function createWarehouseReceiptFromConfirmedPo(tx, po, actorId) {
  const existing = await tx.importReceipt.findFirst({
    where: { purchaseOrderId: po.id, status: { notIn: ["REJECTED", "CANCELLED"] } },
    select: { id: true },
  });
  if (existing) return existing;
  const pendingItems = po.items.map((item) => ({ ...item, pendingQuantity: Math.max(0, Number(item.orderedQuantity) - Number(item.receivedQuantity)) })).filter((item) => item.pendingQuantity > 0);
  if (!pendingItems.length) return null;
  return tx.importReceipt.create({
    data: {
      receiptCode: `GR-PO-${po.id}-${Date.now()}`,
      warehouseId: po.warehouseId,
      supplierId: po.supplierId,
      purchaseOrderId: po.id,
      createdBy: Number(actorId),
      status: "DRAFT",
      note: `Phiếu nhận tự động từ ${po.code} sau khi nhà cung cấp xác nhận`,
      items: { create: pendingItems.map((item) => ({ productId: item.productId, quantity: item.pendingQuantity, acceptedQuantity: item.pendingQuantity, rejectedQuantity: 0, importPrice: item.unitPrice, landedUnitCost: item.unitPrice })) },
    },
    select: { id: true },
  });
}

async function action(userId, id, name, payload) {
  const userRole = await role(userId);
  const po = await get(userId, id);
  const nextStatus = purchaseOrderWorkflow.resolve(name, po.status, userRole);
  return prisma.$transaction(async (tx) => {
    const updated = await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: nextStatus, supplierOrderCode: payload.supplierOrderCode, expectedAt: payload.expectedAt, note: payload.note, orderedAt: name === "send" ? new Date() : undefined, confirmedAt: name === "confirm" ? new Date() : undefined, closedAt: name === "close" ? new Date() : undefined }, include });
    await tx.auditLog.create({ data: { userId: Number(userId), module: "purchase_order", action: `purchase_order.${name}`, description: `Purchase order ${po.code}: ${po.status} -> ${nextStatus}`, oldValue: { status: po.status }, newValue: { status: nextStatus } } });
    if (name === "confirm") {
      const receipt = await createWarehouseReceiptFromConfirmedPo(tx, updated, userId);
      await tx.procurementRequest.update({ where: { id: po.procurementRequestId }, data: { status: "WAITING_WAREHOUSE_RECEIPT" } });
      const recipients = await tx.user.findMany({ where: { status: "ACTIVE", role: { name: "STORE_SUPERVISOR" }, branchStaffs: { some: { branchId: po.warehouse.branchId } } }, select: { id: true } });
      if (recipients.length) await tx.notification.createMany({ data: recipients.map((user) => ({
        userId: user.id,
        title: `PO ${po.code} sẵn sàng nhận`,
        message: `Phiếu nhận #${receipt?.id || "-"} đã tới ${po.warehouse.name}. Vui lòng phân công một nhân viên kho kiểm tra.`,
        entityType: "PURCHASE_ORDER",
        entityId: po.id,
        actionUrl: "/admin/supervisor?section=approvals",
        metadata: { purchaseOrderCode: po.code, receiptId: receipt?.id, warehouseId: po.warehouseId },
      })) });
    }
    return tx.purchaseOrder.findUnique({ where: { id: po.id }, include });
  }, PURCHASE_ORDER_TRANSACTION_OPTIONS);
}

async function createReceipt(userId, id, payload, key) {
  if (await role(userId) !== "WAREHOUSE_STAFF") throw { status: 403, message: "Only warehouse can receive supplier goods" };
  const po = await get(userId, id);
  if (!(po.receipts || []).some((receipt) => Number(receipt.assignedWarehouseStaffId) === Number(userId))) throw { status: 403, code: "GOODS_RECEIPT_ASSIGNEE_MISMATCH", message: "Only the assigned warehouse staff can create this receipt" };
  if (!["SUPPLIER_CONFIRMED", "PARTIALLY_RECEIVED", "DELAYED"].includes(po.status)) throw { status: 400, message: "PO is not receivable" };
  const receiptCode = String(key || `GR-${po.id}-${Date.now()}`).slice(0, 120);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.importReceipt.findUnique({ where: { receiptCode }, include: { items: true } });
    if (existing) return existing;
    const productIds = [...new Set(payload.items.map((item) => Number(item.productId)))];
    const pendingAcceptedRows = await tx.importReceiptItem.groupBy({
      by: ["productId"],
      where: {
        productId: { in: productIds },
        receipt: {
          purchaseOrderId: po.id,
          status: { in: ["DRAFT", "COUNTED", "QC_PENDING"] },
        },
      },
      _sum: { acceptedQuantity: true },
    });
    const pendingAcceptedByProduct = new Map(
      pendingAcceptedRows.map((row) => [Number(row.productId), Number(row._sum.acceptedQuantity || 0)]),
    );
    for (const item of payload.items) {
      const line = po.items.find((row) => row.productId === Number(item.productId));
      if (!line || item.acceptedQuantity + item.rejectedQuantity > item.receivedQuantity) throw { status: 400, message: "Invalid receipt quantities" };
      const availableToReceive = Number(line.orderedQuantity) - Number(line.receivedQuantity) - Number(pendingAcceptedByProduct.get(Number(item.productId)) || 0);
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
  }, PURCHASE_ORDER_TRANSACTION_OPTIONS);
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

async function syncReceiptSerials(tx, receipt, payloadItems) {
  const submitted = new Map((payloadItems || []).map((entry) => [
    Number(entry.itemId),
    (entry.serialNumbers || []).map((value) => String(value).trim()).filter(Boolean),
  ]));
  const normalized = receipt.items.map((item) => ({
    item,
    serialNumbers: submitted.has(Number(item.id))
      ? submitted.get(Number(item.id))
      : (Array.isArray(item.serialNumbers) ? item.serialNumbers : []).map((value) => String(value).trim()).filter(Boolean),
  }));
  const allSerials = normalized.flatMap((entry) => entry.serialNumbers);
  if (new Set(allSerials).size !== allSerials.length) {
    throw { status: 409, code: "DUPLICATE_DEVICE_CODE", message: "Phiếu nhập có mã thiết bị bị trùng." };
  }
  for (const { item, serialNumbers } of normalized) {
    if (serialNumbers.length !== Number(item.acceptedQuantity || 0)) {
      throw { status: 400, code: "DEVICE_CODE_COUNT_MISMATCH", message: `Sản phẩm #${item.productId} phải có đúng ${item.acceptedQuantity || 0} mã thiết bị.` };
    }
  }
  const receiptItemIds = receipt.items.map((item) => Number(item.id));
  const conflict = allSerials.length
    ? await tx.productSerial.findFirst({
        where: { serialNumber: { in: allSerials }, receiptItemId: { notIn: receiptItemIds } },
        select: { serialNumber: true },
      })
    : null;
  if (conflict) {
    throw { status: 409, code: "DEVICE_CODE_ALREADY_EXISTS", message: `Mã thiết bị ${conflict.serialNumber} đã tồn tại trong hệ thống.` };
  }
  await tx.productSerial.deleteMany({
    where: { receiptItemId: { in: receiptItemIds }, orderItemId: null, posOrderItemId: null },
  });
  for (const { item, serialNumbers } of normalized) {
    await tx.importReceiptItem.update({ where: { id: item.id }, data: { serialNumbers } });
    if (serialNumbers.length) {
      await tx.productSerial.createMany({
        data: serialNumbers.map((serialNumber) => ({
          serialNumber,
          productId: item.productId,
          receiptItemId: item.id,
        })),
      });
    }
  }
  return normalized.map(({ item, serialNumbers }) => ({ itemId: item.id, productId: item.productId, serialNumbers }));
}
async function receiptAction(userId, poId, receiptId, name, payload = {}) {
  const userRole = await role(userId);
  if (["count", "submitQc", "cancel", "post", "accept", "reject"].includes(name) && userRole !== "WAREHOUSE_STAFF") throw { status: 403, message: "Only destination warehouse can process this receipt" };
  await get(userId, poId);
  const receipt = await prisma.importReceipt.findFirst({
    where: { id: Number(receiptId), purchaseOrderId: Number(poId) },
    include: { items: true, evidence: true },
  });
  if (!receipt) throw { status: 404, message: "Goods receipt not found" };
  if (userRole === "WAREHOUSE_STAFF" && Number(receipt.assignedWarehouseStaffId) !== Number(userId)) throw { status: 403, code: "GOODS_RECEIPT_ASSIGNEE_MISMATCH", message: "Only the assigned warehouse staff can process this receipt" };
  if (name === "reject") {
    const reason = String(payload.reason || "").trim();
    if (reason.length < 3) throw { status: 400, code: "REJECTION_REASON_REQUIRED", message: "Warehouse must provide a rejection reason" };
    if (!["DRAFT", "COUNTED", "QC_PENDING"].includes(receipt.status)) throw { status: 409, code: "INVALID_GOODS_RECEIPT_STATE", message: "This receipt can no longer be rejected" };
    return prisma.$transaction(async (tx) => {
      const locked = await tx.importReceipt.updateMany({ where: { id: receipt.id, status: receipt.status }, data: { status: "REJECTED", note: reason } });
      if (locked.count !== 1) throw { status: 409, code: "GOODS_RECEIPT_ALREADY_PROCESSED", message: "Receipt was already processed" };
      const purchaseOrder = await tx.purchaseOrder.update({ where: { id: Number(poId) }, data: { status: "DELAYED" }, select: { procurementRequestId: true, code: true } });
      await tx.procurementRequest.update({ where: { id: purchaseOrder.procurementRequestId }, data: { status: "BOD_APPROVED" } });
      const recipients = await tx.user.findMany({ where: { status: "ACTIVE", role: { name: { in: ["BOD", "OPERATIONS_MANAGER"] } } }, select: { id: true, role: { select: { name: true } } } });
      if (recipients.length) await tx.notification.createMany({ data: recipients.map((user) => ({ userId: user.id, title: `Warehouse từ chối nhận ${purchaseOrder.code}`, message: reason, entityType: "PURCHASE_ORDER", entityId: Number(poId), actionUrl: `/${user.role.name === "BOD" ? "admin/bod?section=bodProcurement" : "admin/operations?section=transferHub"}`, metadata: { receiptId: receipt.id, rejectionReason: reason } })) });
      await tx.auditLog.create({ data: { userId: Number(userId), module: "goods_receipt", action: "goods_receipt.rejected", description: `Warehouse rejected goods receipt #${receipt.id}`, oldValue: { status: receipt.status }, newValue: { status: "REJECTED", reason } } });
      return tx.importReceipt.findUnique({ where: { id: receipt.id }, include: { items: true } });
    }, PURCHASE_ORDER_TRANSACTION_OPTIONS);
  }
  if (
    ["post", "accept"].includes(name) &&
    !receipt.evidence.some((item) => item.type === "RECEIPT_PHOTO")
  ) {
    throw {
      status: 400,
      code: "INVENTORY_EVIDENCE_REQUIRED",
      message: "Vui lòng tải ảnh minh chứng nhận hàng trước khi xác nhận nhập kho",
    };
  }
  const transitions = { count: ["DRAFT", "COUNTED"], submitQc: ["COUNTED", "QC_PENDING"], cancel: ["DRAFT", "CANCELLED"] };
  if (!["post", "accept"].includes(name)) {
    const transition = transitions[name];
    if (!transition || receipt.status !== transition[0]) throw { status: 400, message: "Invalid goods receipt transition" };
    return prisma.$transaction(async (tx) => {
      const updated = await tx.importReceipt.update({ where: { id: receipt.id }, data: { status: transition[1], receivedAt: name === "count" ? new Date() : undefined }, include: { items: true } });
      const po = await tx.purchaseOrder.findUnique({ where: { id: Number(poId) }, select: { procurementRequestId: true, warehouse: { select: { branchId: true } } } });
      if (po?.procurementRequestId && name === "count") await tx.procurementRequest.update({ where: { id: po.procurementRequestId }, data: { status: "WAITING_SUPERVISOR_RECEIPT" } });
      if (po?.procurementRequestId && name === "submitQc") await tx.procurementRequest.update({ where: { id: po.procurementRequestId }, data: { status: "WAITING_WAREHOUSE_RECEIPT" } });
      if (po?.procurementRequestId && name === "reject") await tx.procurementRequest.update({ where: { id: po.procurementRequestId }, data: { status: "BOD_APPROVED" } });
      await tx.auditLog.create({ data: { userId: Number(userId), module: "goods_receipt", action: `goods_receipt.${name}`, description: `Goods receipt #${receipt.id}: ${receipt.status} -> ${transition[1]}`, oldValue: { status: receipt.status }, newValue: { status: transition[1] } } });
      return updated;
    });
  }
  const expectedStatus = name === "accept" ? "DRAFT" : "QC_PENDING";
  if (receipt.status !== expectedStatus) throw { status: 400, message: name === "accept" ? "Receipt is no longer waiting for Warehouse confirmation" : "Receipt must pass counting and QC before posting" };
  return prisma.$transaction(async (tx) => {
    const locked = await tx.importReceipt.updateMany({ where: { id: receipt.id, status: expectedStatus }, data: { status: "POSTED", receivedAt: new Date(), postedAt: new Date() } });
    if (locked.count !== 1) return tx.importReceipt.findUnique({ where: { id: receipt.id }, include: { items: true, evidence: true } });
    const confirmedSerials = await syncReceiptSerials(tx, receipt, payload.items);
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
    const purchaseOrder = await tx.purchaseOrder.findUnique({ where: { id: Number(poId) }, select: { procurementRequestId: true, code: true } });
    if (purchaseOrder?.procurementRequestId) {
      await tx.procurementRequest.update({ where: { id: purchaseOrder.procurementRequestId }, data: { status: "COMPLETED", importReceiptId: receipt.id, completedAt: new Date() } });
    }
    const recipients = await tx.user.findMany({ where: { status: "ACTIVE", role: { name: { in: ["BOD", "OPERATIONS_MANAGER"] } } }, select: { id: true, role: { select: { name: true } } } });
    if (recipients.length) await tx.notification.createMany({ data: recipients.map((user) => ({ userId: user.id, title: `Warehouse đã xác nhận nhập ${purchaseOrder.code}`, message: `Phiếu nhận #${receipt.id} đã được ghi sổ tồn kho và hoàn tất.`, entityType: "PURCHASE_ORDER", entityId: Number(poId), actionUrl: `/${user.role.name === "BOD" ? "admin/bod?section=bodProcurement" : "admin/operations?section=transferHub"}`, metadata: { receiptId: receipt.id, status: "POSTED" } })) });
    await tx.auditLog.create({ data: { userId: Number(userId), module: "goods_receipt", action: "goods_receipt.posted", description: `Posted goods receipt #${receipt.id}`, newValue: { status: "POSTED", purchaseOrderId: Number(poId), deviceSerials: confirmedSerials } } });
    return tx.importReceipt.findUnique({ where: { id: receipt.id }, include: { items: true, evidence: true } });
  }, PURCHASE_ORDER_TRANSACTION_OPTIONS);
}
async function addReceiptEvidence(userId, poId, receiptId, payload) { await get(userId, poId); const receipt = await prisma.importReceipt.findFirst({ where: { id: Number(receiptId), purchaseOrderId: Number(poId) } }); if (!receipt) throw { status: 404, message: "Goods receipt not found" }; return prisma.importReceiptEvidence.create({ data: { receiptId: receipt.id, type: payload.type, url: payload.url, uploadedBy: Number(userId) } }); }
export { action, addReceiptEvidence, assignReceiptReceiver, createReceipt, get, list, receiptAction, receiptReceiverOptions };
