import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { notifyRole, reservePosInventory } from "@/modules/workbench/repository/workbench-shared.repository.js";
import afterSalesWorkflow from "../domain/after-sales.workflow.js";
import { buildWarrantyCoverage } from "../domain/warranty-coverage.js";

const detail = { history: { orderBy: { createdAt: "asc" } }, refunds: { orderBy: { createdAt: "desc" } }, evidence: { orderBy: { createdAt: "desc" } }, replacement: true, faultyProduct: true };
const terminalStatuses = ["COMPLETED", "REJECTED", "CANCELLED"];
async function actor(id) { const user = await prisma.user.findUnique({ where: { id: Number(id) }, select: { role: { select: { name: true } }, branchStaffs: { select: { branchId: true } }, managedBranches: { select: { id: true } } } }); if (!user) throw { status: 401, message: "Unauthorized" }; const global = ["SYSTEM_ADMIN", "OPERATIONS_MANAGER", "BOD"].includes(user.role.name); return { role: user.role.name, branches: global ? null : [...new Set([...user.branchStaffs.map((item) => item.branchId), ...user.managedBranches.map((item) => item.id)])] }; }
async function list(userId, query = {}) { const scope = await actor(userId); return prisma.afterSalesCase.findMany({ where: { ...(scope.branches ? { branchId: { in: scope.branches } } : {}), ...(query.status ? { status: query.status } : {}), ...(query.type ? { type: query.type } : {}) }, include: detail, orderBy: { requestedAt: "desc" }, take: Number(query.limit) || 100 }); }
async function get(userId, id) { const scope = await actor(userId); const row = await prisma.afterSalesCase.findFirst({ where: { id: Number(id), ...(scope.branches ? { branchId: { in: scope.branches } } : {}) }, include: detail }); if (!row) throw { status: 404, code: "AFTER_SALES_NOT_FOUND", message: "After-sales case not found" }; return row; }

function addBusinessDays(startAt, days) {
  const result = new Date(startAt);
  let remaining = days;
  while (remaining > 0) { result.setDate(result.getDate() + 1); if (![0, 6].includes(result.getDay())) remaining -= 1; }
  return result;
}

function assertWarranty(product, componentType, startAt) {
  const months = componentType === "BATTERY" ? 12 : componentType === "ACCESSORY" ? 6 : Number(product?.warrantyMonths ?? 24);
  if (!months) throw { status: 400, code: "WARRANTY_NOT_AVAILABLE", message: "Product has no active warranty policy" };
  const expiresAt = new Date(startAt); expiresAt.setMonth(expiresAt.getMonth() + months);
  if (expiresAt < new Date()) throw { status: 400, code: "WARRANTY_EXPIRED", message: "Product warranty has expired" };
  return { componentType, warrantyMonths: months, warrantyStartedAt: new Date(startAt).toISOString(), warrantyExpiresAt: expiresAt.toISOString() };
}

async function create(userId, payload) {
  const scope = await actor(userId);
  if (scope.role === "CUSTOMER" && Number(payload.customerId) !== Number(userId)) {
    throw { status: 403, code: "PERMISSION_DENIED", message: "Customer can only create an after-sales case for their own account" };
  }
  let branchId; let item; let order; let itemFilter; let warrantyStart;
  if (payload.orderId) {
    order = await prisma.order.findFirst({ where: { id: Number(payload.orderId), customerId: Number(payload.customerId) }, include: { items: { include: { product: true } } } });
    if (!order || order.status !== "DELIVERED") throw { status: 400, message: "Online order must be delivered" };
    item = order.items.find((row) => row.id === Number(payload.orderItemId)); branchId = order.branchId; itemFilter = { orderItemId: Number(payload.orderItemId) }; warrantyStart = order.deliveredAt || order.updatedAt || order.createdAt;
  } else {
    order = await prisma.posOrder.findFirst({ where: { id: Number(payload.posOrderId), customerId: Number(payload.customerId) }, include: { items: { include: { product: true } } } });
    if (!order || order.status !== "COMPLETED") throw { status: 400, message: "POS order must be completed before after-sales" };
    item = order.items.find((row) => row.id === Number(payload.posOrderItemId)); branchId = order.branchId; itemFilter = { posOrderItemId: Number(payload.posOrderItemId) }; warrantyStart = order.createdAt;
  }
  if (scope.role !== "CUSTOMER" && scope.branches && !scope.branches.includes(Number(branchId))) {
    throw { status: 403, code: "BRANCH_SCOPE_DENIED", message: "Order is outside the staff member's assigned branch" };
  }
  if (!item || Number(item.productId) !== Number(payload.productId)) throw { status: 400, message: "Invalid order item" };
  const purchaseAt = new Date(order.createdAt);
  const exchangeExpiresAt = new Date(purchaseAt); exchangeExpiresAt.setDate(exchangeExpiresAt.getDate() + 15);
  if (["WARRANTY", "EXCHANGE"].includes(payload.type) && payload.componentType === "MAIN_DEVICE" && !payload.serialNumber) throw { status: 400, code: "SERIAL_REQUIRED", message: "Serial is required for the main device" };
  if (payload.type === "EXCHANGE" && exchangeExpiresAt < new Date()) throw { status: 400, code: "EXCHANGE_WINDOW_EXPIRED", message: "The 15-day replacement window has expired" };
  if (payload.type === "EXCHANGE" && payload.originalBoxIntact !== true) throw { status: 400, code: "ORIGINAL_BOX_REQUIRED", message: "An intact original box is required for replacement" };
  const claimed = await prisma.afterSalesCase.aggregate({ where: { ...itemFilter, status: { notIn: terminalStatuses } }, _sum: { requestedQuantity: true } });
  if (Number(claimed._sum.requestedQuantity || 0) + Number(payload.requestedQuantity) > Number(item.quantity)) throw { status: 409, code: "AFTER_SALES_QUANTITY_EXCEEDED", message: "Active after-sales quantity exceeds purchased quantity" };
  let serialVerified = false;
  if (payload.serialNumber) {
    const duplicate = await prisma.afterSalesCase.findFirst({ where: { serialNumber: payload.serialNumber, status: { notIn: terminalStatuses } } });
    if (duplicate) throw { status: 409, code: "SERIAL_ALREADY_IN_ACTIVE_CASE", message: "Serial already belongs to an active after-sales case" };
    serialVerified = Boolean(await prisma.productSerial.findFirst({ where: { serialNumber: payload.serialNumber, productId: Number(payload.productId), ...(payload.orderItemId ? { orderItemId: Number(payload.orderItemId) } : { posOrderItemId: Number(payload.posOrderItemId) }) } }));
    if (!serialVerified) throw { status: 400, code: "SERIAL_NOT_FOUND", message: "Serial is not registered for this product" };
  }
  const warranty = payload.type === "WARRANTY" ? assertWarranty(item.product, payload.componentType, warrantyStart) : {};
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const lockedClaim = await tx.afterSalesCase.aggregate({ where: { ...itemFilter, status: { notIn: terminalStatuses } }, _sum: { requestedQuantity: true } });
    if (Number(lockedClaim._sum.requestedQuantity || 0) + Number(payload.requestedQuantity) > Number(item.quantity)) throw { status: 409, code: "AFTER_SALES_QUANTITY_EXCEEDED", message: "Active after-sales quantity exceeds purchased quantity" };
    if (payload.serialNumber) {
      const activeSerial = await tx.afterSalesCase.findFirst({ where: { serialNumber: payload.serialNumber, status: { notIn: terminalStatuses } }, select: { id: true } });
      if (activeSerial) throw { status: 409, code: "SERIAL_ALREADY_IN_ACTIVE_CASE", message: "Serial already belongs to an active after-sales case" };
    }
    return tx.afterSalesCase.create({ data: { code: `AS-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ticketId: payload.ticketId, customerId: payload.customerId, branchId, orderId: payload.orderId, posOrderId: payload.posOrderId, orderItemId: payload.orderItemId, posOrderItemId: payload.posOrderItemId, productId: payload.productId, type: payload.type, componentType: payload.componentType, requestedQuantity: payload.requestedQuantity, serialNumber: payload.serialNumber, reason: payload.reason, inspectionDueAt: addBusinessDays(now, 3), resolutionDueAt: addBusinessDays(now, 13), policySnapshot: { version: "ROBOROCK_VN_2026_07", sourceUrl: "https://roborock.com.vn/pages/chinh-sach-bao-hanh-doi-tra", orderStatus: order.status, purchaseAt: purchaseAt.toISOString(), unitPrice: Number(item.price), capturedAt: now.toISOString(), serialVerified, originalBoxIntact: payload.originalBoxIntact ?? null, sealIntact: payload.sealIntact ?? null, unauthorizedRepair: payload.unauthorizedRepair ?? null, exchangeDays: 15, exchangeExpiresAt: exchangeExpiresAt.toISOString(), requiresExceptionApproval: payload.type === "RETURN", ...warranty }, history: { create: { toStatus: "SUBMITTED", changedBy: Number(userId), note: payload.reason } } }, include: detail });
  }, { isolationLevel: "Serializable" });
}

async function receiveIntoFaultyStock(tx, afterSalesCase, actorId, quantity) {
  const warehouse = await tx.warehouse.findFirst({ where: { branchId: afterSalesCase.branchId }, orderBy: { id: "asc" } });
  if (!warehouse) throw { status: 409, code: "BRANCH_WAREHOUSE_NOT_FOUND", message: "Branch has no warehouse for returned product" };
  const faulty = await tx.faultyProduct.create({ data: { warehouseId: warehouse.id, productId: afterSalesCase.productId, reportedBy: actorId, afterSalesCaseId: afterSalesCase.id, quantity, reason: `Customer return ${afterSalesCase.code}: ${afterSalesCase.reason}` } });
  await tx.inventory.upsert({ where: { uq_inventories_wh_prod: { warehouseId: warehouse.id, productId: afterSalesCase.productId } }, update: { faultyQuantity: { increment: quantity } }, create: { warehouseId: warehouse.id, productId: afterSalesCase.productId, availableQuantity: 0, faultyQuantity: quantity } });
  await tx.inventoryTransaction.create({ data: { warehouseId: warehouse.id, productId: afterSalesCase.productId, type: "CUSTOMER_RETURN_RECEIPT", quantity, faultyProductId: faulty.id, createdBy: actorId } });
}

async function releaseRepairedProduct(tx, afterSalesCase, actorId) {
  const repaired = afterSalesCase.history.some((entry) => ["REPAIRING", "QUALITY_CHECK"].includes(entry.toStatus));
  if (!repaired || !afterSalesCase.faultyProduct) return;
  const quantity = Math.min(afterSalesCase.faultyProduct.quantity, afterSalesCase.acceptedQuantity);
  if (!quantity) return;
  await tx.faultyProduct.update({ where: { id: afterSalesCase.faultyProduct.id }, data: { quantity: { decrement: quantity }, status: "RESOLVED", resolvedBy: actorId, resolvedAt: new Date() } });
  await tx.inventory.update({ where: { uq_inventories_wh_prod: { warehouseId: afterSalesCase.faultyProduct.warehouseId, productId: afterSalesCase.productId } }, data: { faultyQuantity: { decrement: quantity } } });
  await tx.inventoryTransaction.create({ data: { warehouseId: afterSalesCase.faultyProduct.warehouseId, productId: afterSalesCase.productId, type: "FAULTY_RELEASE", quantity, faultyProductId: afterSalesCase.faultyProduct.id, createdBy: actorId } });
}

async function action(userId, id, name, payload = {}) {
  const scope = await actor(userId); const current = await get(userId, id); const nextStatus = afterSalesWorkflow.resolve(name, current.status, scope.role);
  if (name === "approve-exchange" && current.type !== "EXCHANGE") throw { status: 409, code: "RESOLUTION_TYPE_MISMATCH", message: "Only an exchange request can be approved for replacement" };
  if (name === "approve-return" && current.type !== "RETURN") throw { status: 409, code: "RESOLUTION_TYPE_MISMATCH", message: "Only an exceptional return request can be approved for refund" };
  if (name === "approve-repair" && current.type !== "WARRANTY") throw { status: 409, code: "RESOLUTION_TYPE_MISMATCH", message: "Only a warranty request can be approved for repair" };
  const acceptedQuantity = name === "receive" ? Number(payload.acceptedQuantity ?? current.requestedQuantity) : undefined;
  if (name === "receive" && (!acceptedQuantity || acceptedQuantity > current.requestedQuantity)) throw { status: 400, message: "Accepted quantity must be within requested quantity" };
  if (name === "reject" && !payload.rejectionReasonCode) throw { status: 400, code: "REJECTION_REASON_REQUIRED", message: "A standardized rejection reason is required" };
  if (name === "handover" && current.status === "EXCHANGE_APPROVED" && !current.replacement) throw { status: 409, code: "REPLACEMENT_ORDER_REQUIRED", message: "Create the replacement order before handover" };
  if (name === "handover" && current.status === "EXCHANGE_APPROVED" && current.replacement) {
    const ready = current.replacement.replacementOrderId
      ? await prisma.order.findFirst({ where: { id: current.replacement.replacementOrderId, status: { in: ["READY_TO_SHIP", "SHIPPING", "DELIVERED"] } }, select: { id: true } })
      : await prisma.posOrder.findFirst({ where: { id: current.replacement.replacementPosOrderId, status: "COMPLETED" }, select: { id: true } });
    if (!ready) throw { status: 409, code: "REPLACEMENT_NOT_READY", message: "Replacement order must be fulfilled before customer handover" };
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.afterSalesCase.updateMany({ where: { id: current.id, version: current.version, status: current.status }, data: { status: nextStatus, version: { increment: 1 }, acceptedQuantity, rejectionReasonCode: name === "reject" ? payload.rejectionReasonCode : undefined, assignedServiceId: name === "review" ? Number(userId) : undefined, assignedTechId: name === "inspect" ? Number(userId) : undefined, approvedBy: name.startsWith("approve-") ? Number(userId) : undefined, receivedBy: name === "receive" ? Number(userId) : undefined, completedBy: name === "complete" ? Number(userId) : undefined, resolutionType: payload.resolutionType, resolutionNote: payload.note, approvedAt: name.startsWith("approve-") ? new Date() : undefined, receivedAt: name === "receive" ? new Date() : undefined, completedAt: name === "complete" ? new Date() : undefined } });
    if (updated.count !== 1) throw { status: 409, code: "STALE_WORKFLOW_VERSION", message: "After-sales case was changed by another user" };
    if (name === "receive") await receiveIntoFaultyStock(tx, current, Number(userId), acceptedQuantity);
    if (name === "complete") await releaseRepairedProduct(tx, current, Number(userId));
    await tx.afterSalesHistory.create({ data: { caseId: current.id, fromStatus: current.status, toStatus: nextStatus, changedBy: Number(userId), note: payload.note } });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

async function refund(userId, id, payload, key) {
  const scope = await actor(userId);
  if (!["BOD", "SYSTEM_ADMIN"].includes(scope.role)) throw { status: 403, message: "Only BOD can approve an exceptional refund" };
  const current = await get(userId, id);
  if (current.status !== "RETURN_APPROVED") throw { status: 400, message: "Return must be approved first" };
  const idempotencyKey = String(key || `REF-${current.id}-${Date.now()}`).slice(0, 120);
  const previous = await prisma.afterSalesRefund.findUnique({ where: { idempotencyKey } });
  if (previous) return previous;
  const paymentWhere = { ...(current.orderId ? { orderId: current.orderId } : { posOrderId: current.posOrderId }), status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } };
  const payment = payload.paymentId
    ? await prisma.payment.findFirst({ where: { id: Number(payload.paymentId), ...paymentWhere } })
    : await prisma.payment.findFirst({ where: paymentWhere, orderBy: { paidAt: "desc" } });
  if (!payment) throw { status: 400, message: "No refundable payment belongs to this order" };
  return prisma.$transaction(async (tx) => {
    const lockedCase = await tx.afterSalesCase.findUnique({ where: { id: current.id } });
    if (!lockedCase || lockedCase.status !== "RETURN_APPROVED") throw { status: 409, code: "REFUND_STATE_CHANGED", message: "Return case is no longer refundable" };
    const existingRefund = await tx.afterSalesRefund.findUnique({ where: { idempotencyKey } });
    if (existingRefund) return existingRefund;
    const [paymentRefunded, caseRefunded] = await Promise.all([
      tx.afterSalesRefund.aggregate({ where: { paymentId: payment.id, status: "SUCCEEDED" }, _sum: { amount: true } }),
      tx.afterSalesRefund.aggregate({ where: { caseId: current.id, status: "SUCCEEDED" }, _sum: { amount: true } }),
    ]);
    const nextPaymentTotal = Number(paymentRefunded._sum.amount || 0) + Number(payload.amount);
    const nextCaseTotal = Number(caseRefunded._sum.amount || 0) + Number(payload.amount);
    const caseLimit = Number(lockedCase.policySnapshot?.unitPrice || payment.amount) * Number(lockedCase.acceptedQuantity || lockedCase.requestedQuantity);
    if (nextPaymentTotal > Number(payment.amount) || nextCaseTotal > caseLimit) throw { status: 400, code: "REFUND_LIMIT_EXCEEDED", message: "Refund exceeds case or payment amount" };
    const result = await tx.afterSalesRefund.create({ data: { caseId: current.id, paymentId: payment.id, amount: payload.amount, status: "SUCCEEDED", idempotencyKey, approvedBy: Number(userId), processedBy: Number(userId), transactionCode: `SANDBOX-REF-${Date.now()}`, processedAt: new Date() } });
    await tx.payment.update({ where: { id: payment.id }, data: { status: nextPaymentTotal === Number(payment.amount) ? "REFUNDED" : "PARTIALLY_REFUNDED" } });
    await tx.afterSalesCase.update({ where: { id: current.id }, data: { status: "COMPLETED", completedBy: Number(userId), completedAt: new Date(), resolutionType: "REFUND", resolutionNote: `Sandbox refund ${payload.amount}` } });
    await tx.afterSalesHistory.create({ data: { caseId: current.id, fromStatus: current.status, toStatus: "COMPLETED", changedBy: Number(userId), note: `Sandbox refund ${payload.amount}` } });
    return result;
  }, { isolationLevel: "Serializable" });
}
async function addEvidence(userId, id, payload) { await get(userId, id); return prisma.afterSalesEvidence.create({ data: { caseId: Number(id), type: payload.type, url: payload.url, uploadedBy: Number(userId) } }); }
async function listSelf(userId, query = {}) { return prisma.afterSalesCase.findMany({ where: { customerId: Number(userId), ...(query.status ? { status: query.status } : {}), ...(query.type ? { type: query.type } : {}) }, include: detail, orderBy: { requestedAt: "desc" }, take: Number(query.limit) || 100 }); }
async function listWarrantyItems(userId) {
  const [onlineOrders, posOrders, cases] = await Promise.all([
    prisma.order.findMany({ where: { customerId: Number(userId), status: "DELIVERED" }, select: { id: true, code: true, deliveredAt: true, createdAt: true, items: { select: { id: true, quantity: true, productId: true, product: { select: { name: true, sku: true, thumbnail: true, warrantyMonths: true } }, serials: { select: { serialNumber: true } } } } }, orderBy: { deliveredAt: "desc" } }),
    prisma.posOrder.findMany({ where: { customerId: Number(userId), status: "COMPLETED" }, select: { id: true, createdAt: true, items: { select: { id: true, quantity: true, productId: true, product: { select: { name: true, sku: true, thumbnail: true, warrantyMonths: true } }, serials: { select: { serialNumber: true } } } } }, orderBy: { createdAt: "desc" } }),
    prisma.afterSalesCase.findMany({ where: { customerId: Number(userId) }, select: { id: true, code: true, type: true, status: true, orderItemId: true, posOrderItemId: true, serialNumber: true, componentType: true, requestedAt: true }, orderBy: { requestedAt: "desc" } }),
  ]);
  const rows = [];
  function append(sourceType, order, item, purchaseAt) {
    const itemCases = cases.filter((entry) => sourceType === "ONLINE" ? entry.orderItemId === item.id : entry.posOrderItemId === item.id);
    const serials = item.serials.map((entry) => entry.serialNumber);
    for (let index = 0; index < item.quantity; index += 1) {
      const serialNumber = serials[index] || null;
      rows.push({
        id: `${sourceType}-${item.id}-${serialNumber || index + 1}`,
        sourceType,
        orderId: order.id,
        orderCode: sourceType === "ONLINE" ? order.code : `POS-${order.id}`,
        orderItemId: sourceType === "ONLINE" ? item.id : null,
        posOrderItemId: sourceType === "POS" ? item.id : null,
        productId: item.productId,
        product: item.product,
        serialNumber,
        purchaseAt,
        coverage: buildWarrantyCoverage(purchaseAt, item.product.warrantyMonths ?? 24),
        cases: serialNumber ? itemCases.filter((entry) => !entry.serialNumber || entry.serialNumber === serialNumber) : (index === 0 ? itemCases : itemCases.filter((entry) => !entry.serialNumber)),
      });
    }
  }
  for (const order of onlineOrders) for (const item of order.items) append("ONLINE", order, item, order.deliveredAt || order.createdAt);
  for (const order of posOrders) for (const item of order.items) append("POS", order, item, order.createdAt);
  return rows.sort((left, right) => new Date(right.purchaseAt) - new Date(left.purchaseAt));
}
async function getSelf(userId, id) { const row = await prisma.afterSalesCase.findFirst({ where: { id: Number(id), customerId: Number(userId) }, include: detail }); if (!row) throw { status: 404, code: "AFTER_SALES_NOT_FOUND", message: "After-sales case not found" }; return row; }
async function createSelf(userId, payload) { return create(userId, { ...payload, customerId: Number(userId) }); }
async function addSelfEvidence(userId, id, payload) { await getSelf(userId, id); return prisma.afterSalesEvidence.create({ data: { caseId: Number(id), type: payload.type, url: payload.url, uploadedBy: Number(userId) } }); }
async function createReplacement(userId, id, payload) {
  const scope = await actor(userId);
  if (!["STORE_SUPERVISOR", "BOD", "SYSTEM_ADMIN"].includes(scope.role)) throw { status: 403, message: "Role cannot create replacement" };
  const current = await get(userId, id);
  if (current.status !== "EXCHANGE_APPROVED") throw { status: 400, message: "Exchange must be approved first" };
  if (current.replacement) return current.replacement;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.replacementOrderLink.findUnique({ where: { caseId: current.id } });
    if (existing) return existing;
    let replacementOrderId;
    let replacementPosOrderId;
    const quantity = current.acceptedQuantity || current.requestedQuantity;

    if (current.orderId) {
      const source = await tx.order.findUnique({ where: { id: current.orderId } });
      const order = await tx.order.create({
        data: {
          code: `EX-${current.id}-${Date.now()}`.slice(0, 32),
          customerId: current.customerId,
          branchId: current.branchId,
          assignedStaffId: Number(userId),
          shippingAddress: source.shippingAddress,
          paymentMethod: source.paymentMethod,
          status: "CONFIRMED",
          totalAmount: payload.priceDifference,
          shippingFee: 0,
          note: `Replacement for ${current.code}${payload.note ? `: ${payload.note}` : ""}`,
          confirmedAt: new Date(),
          items: { create: { productId: current.productId, quantity, price: payload.priceDifference ? Number(payload.priceDifference) / quantity : 0 } },
        },
      });
      replacementOrderId = order.id;
    } else {
      const source = await tx.posOrder.findUnique({ where: { id: current.posOrderId } });
      const isPaid = Number(payload.priceDifference || 0) <= 0;
      if (isPaid) {
        await reservePosInventory(tx, {
          branchId: current.branchId,
          items: [{ productId: current.productId, quantity }],
        });
      }
      const order = await tx.posOrder.create({
        data: {
          branchId: current.branchId,
          staffId: Number(userId),
          customerId: current.customerId,
          totalAmount: payload.priceDifference,
          paymentMethod: source.paymentMethod,
          status: isPaid ? "PAID" : "PENDING_PAYMENT",
          note: `Replacement for ${current.code}${payload.note ? `: ${payload.note}` : ""}`,
          items: { create: { productId: current.productId, quantity, price: payload.priceDifference ? Number(payload.priceDifference) / quantity : 0 } },
        },
      });
      replacementPosOrderId = order.id;
      if (isPaid) {
        await notifyRole(tx, {
          roleName: ROLES.WAREHOUSE_STAFF,
          branchId: current.branchId,
          title: `Đơn POS đổi hàng #${order.id} chờ xuất kho`,
          message: `Đơn POS đổi hàng #${order.id} đã giữ tồn và đang chờ xác nhận xuất kho.`,
        });
      }
    }

    const link = await tx.replacementOrderLink.create({
      data: { caseId: current.id, replacementOrderId, replacementPosOrderId, priceDifference: payload.priceDifference, createdBy: Number(userId) },
    });
    await tx.afterSalesHistory.create({
      data: {
        caseId: current.id,
        fromStatus: current.status,
        toStatus: current.status,
        changedBy: Number(userId),
        note: "Replacement order created",
        metadata: { replacementOrderId, replacementPosOrderId, priceDifference: payload.priceDifference },
      },
    });
    return link;
  });
}

export { action, addEvidence, addSelfEvidence, create, createSelf, createReplacement, get, getSelf, list, listSelf, listWarrantyItems, refund };
