import prisma from "@/config/prisma.js";
import { uploadImage } from "@/config/cloudinary.js";
import { ROLES } from "@/shared/constants/roles.js";
import { notifyRole, notifyUsers, reservePosInventory } from "@/modules/workbench/repository/workbench-shared.repository.js";
import afterSalesWorkflow from "../domain/after-sales.workflow.js";
import { buildWarrantyCoverage } from "../domain/warranty-coverage.js";
import { canStartInspection, resolveInspectionStatus } from "../domain/warranty-workflow.policy.js";
import { assertSupervisorReplacementDecision, assertWarehouseReplacementIssue } from "../domain/warranty-replacement.policy.js";
import { EXTERNAL_REPAIR_VISIBLE_STATUSES, getExternalRepairDecisionConfig, resolveExternalRepairCustodyAction, resolveExternalRepairDecision, resolveWarehouseExternalRepairAction } from "../domain/external-repair.policy.js";

const detail = { history: { orderBy: { createdAt: "asc" } }, refunds: { orderBy: { createdAt: "desc" } }, evidence: { orderBy: { createdAt: "desc" } }, replacement: true, faultyProduct: true, externalRepair: true };
const terminalStatuses = ["COMPLETED", "REJECTED", "CANCELLED"];
async function attachProducts(rows) {
  const list = Array.isArray(rows) ? rows : [rows];
  const productIds = [...new Set(list.map((row) => row?.productId).filter(Boolean))];
  const orderIds = [...new Set(list.map((row) => row?.orderId).filter(Boolean))];
  const posOrderIds = [...new Set(list.map((row) => row?.posOrderId).filter(Boolean))];
  const customerIds = [...new Set(list.map((row) => row?.customerId).filter(Boolean))];
  const branchIds = [...new Set(list.map((row) => row?.branchId).filter(Boolean))];
  const staffIds = [...new Set(list.flatMap((row) => [
    row?.assignedTechId,
    row?.assignedServiceId,
    row?.approvedBy,
    ...(row?.history || []).map((entry) => entry.changedBy),
  ]).filter(Boolean))];
  const [products, orders, posOrders, customers, branches, staff] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, sku: true, thumbnail: true } }),
    prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, code: true, createdAt: true } }),
    prisma.posOrder.findMany({ where: { id: { in: posOrderIds } }, select: { id: true, createdAt: true } }),
    prisma.user.findMany({ where: { id: { in: customerIds } }, select: { id: true, fullName: true, email: true, profiles: { select: { phone: true, address: true }, orderBy: { isDefault: "desc" }, take: 1 } } }),
    prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, address: true, phone: true, openingHours: true } }),
    prisma.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, fullName: true, email: true, role: { select: { name: true } } } }),
  ]);
  const productById = new Map(products.map((product) => [product.id, product]));
  const orderById = new Map(orders.map((order) => [order.id, { ...order, source: "ONLINE" }]));
  const posOrderById = new Map(posOrders.map((order) => [order.id, { ...order, code: `POS-${order.id}`, source: "POS" }]));
  const customerById = new Map(customers.map(({ profiles, ...customer }) => [customer.id, { ...customer, phone: profiles[0]?.phone || null, address: profiles[0]?.address || null }]));
  const branchById = new Map(branches.map((branch) => [branch.id, branch]));
  const staffById = new Map(staff.map((user) => [user.id, user]));
  const enriched = list.map((row) => ({
    ...row,
    product: productById.get(row.productId) || null,
    customer: customerById.get(row.customerId) || null,
    branch: branchById.get(row.branchId) || null,
    assignedTech: staffById.get(row.assignedTechId) || null,
    assignedService: staffById.get(row.assignedServiceId) || null,
    approver: staffById.get(row.approvedBy) || null,
    history: (row.history || []).map((entry) => ({ ...entry, actor: staffById.get(entry.changedBy) || null })),
    sourceOrder: row.orderId ? orderById.get(row.orderId) || null : posOrderById.get(row.posOrderId) || null,
  }));
  return Array.isArray(rows) ? enriched : enriched[0];
}
async function actor(id) { const user = await prisma.user.findUnique({ where: { id: Number(id) }, select: { role: { select: { name: true } }, branchStaffs: { select: { branchId: true } }, managedBranches: { select: { id: true } } } }); if (!user) throw { status: 401, message: "Unauthorized" }; const global = ["SYSTEM_ADMIN", "OPERATIONS_MANAGER", "BOD"].includes(user.role.name); return { role: user.role.name, branches: global ? null : [...new Set([...user.branchStaffs.map((item) => item.branchId), ...user.managedBranches.map((item) => item.id)])] }; }
function afterSalesVisibility(scope) {
  // Service handles complaint tickets; warranty/return/exchange cases belong to Tech.
  if (scope.role === ROLES.CUSTOMER_SERVICE_STAFF) return { id: -1 };
  // Warehouse must not see or act on replacement requests before branch approval.
  if (scope.role === ROLES.WAREHOUSE_STAFF) {
    return { OR: [
      { type: { not: "WARRANTY" } },
      { status: { in: ["REPLACEMENT_APPROVED", "WAITING_SUPPLIER_DISPATCH", "SENT_TO_SUPPLIER", "READY_TO_DELIVER_REPLACEMENT", "WAITING_WAREHOUSE_EXTERNAL_RECEIPT", "WAITING_WAREHOUSE_EXTERNAL_SEND", "WAITING_EXTERNAL_REPAIR", "WAITING_CUSTOMER_PICKUP", "COMPLETED"] } },
    ] };
  }
  return {};
}
function externalRepairListWhere(scope) {
  if (scope.role === ROLES.TECHNICAL_STAFF) {
    return { OR: [
      { externalRepair: { isNot: null } },
      { status: { in: ["READY_TO_RETURN", "TECHNICAL_REPAIR_REVIEW_REQUIRED"] }, OR: [{ warrantyStatus: "EXPIRED" }, { inspectionResult: { in: ["WARRANTY_REJECTED", "OUT_OF_WARRANTY_PAID_REPAIR"] } }] },
    ] };
  }
  if (scope.role === ROLES.WAREHOUSE_STAFF) {
    return { externalRepair: { isNot: null }, OR: [
      { status: "WAITING_WAREHOUSE_EXTERNAL_RECEIPT" },
      { status: "WAITING_WAREHOUSE_EXTERNAL_SEND", externalRepair: { warehouseReceivedAt: { not: null } } },
      { status: { in: ["WAITING_EXTERNAL_REPAIR", "WAITING_CUSTOMER_PICKUP"] } },
    ] };
  }
  const statuses = EXTERNAL_REPAIR_VISIBLE_STATUSES[scope.role];
  return statuses ? { externalRepair: { isNot: null }, status: { in: statuses } } : { externalRepair: { isNot: null } };
}
async function list(userId, query = {}) { const scope = await actor(userId); const rows = await prisma.afterSalesCase.findMany({ where: { AND: [afterSalesVisibility(scope), ...(scope.branches ? [{ branchId: { in: scope.branches } }] : []), ...(query.flow === "externalRepair" ? [externalRepairListWhere(scope)] : []), ...(query.status ? [{ status: query.status }] : []), ...(query.type ? [{ type: query.type }] : [])] }, include: detail, orderBy: { requestedAt: "desc" }, take: Number(query.limit) || 100 }); return attachProducts(rows); }
async function get(userId, id) { const scope = await actor(userId); const row = await prisma.afterSalesCase.findFirst({ where: { id: Number(id), ...afterSalesVisibility(scope), ...(scope.branches ? { branchId: { in: scope.branches } } : {}) }, include: detail }); if (!row) throw { status: 404, code: "AFTER_SALES_NOT_FOUND", message: "After-sales case not found" }; return attachProducts(row); }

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
  return { componentType, warrantyMonths: months, warrantyStartedAt: new Date(startAt).toISOString(), warrantyExpiresAt: expiresAt.toISOString(), warrantyStatus: expiresAt >= new Date() ? "ACTIVE" : "EXPIRED" };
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
  if (payload.componentType === "MAIN_DEVICE" && Number(payload.requestedQuantity) !== 1) throw { status: 400, code: "MAIN_DEVICE_SINGLE_UNIT_REQUIRED", message: "A main-device case must contain exactly one physical unit" };
  const purchaseAt = new Date(order.createdAt);
  const exchangeExpiresAt = new Date(purchaseAt); exchangeExpiresAt.setDate(exchangeExpiresAt.getDate() + 15);
  if (payload.type === "EXCHANGE" && payload.componentType === "MAIN_DEVICE" && !payload.serialNumber) throw { status: 400, code: "SERIAL_REQUIRED", message: "Serial is required for a main-device exchange" };
  if (payload.type === "EXCHANGE" && exchangeExpiresAt < new Date()) throw { status: 400, code: "EXCHANGE_WINDOW_EXPIRED", message: "The 15-day replacement window has expired" };
  if (payload.type === "EXCHANGE" && payload.originalBoxIntact !== true) throw { status: 400, code: "ORIGINAL_BOX_REQUIRED", message: "An intact original box is required for replacement" };
  const claimed = await prisma.afterSalesCase.aggregate({ where: { ...itemFilter, status: { notIn: terminalStatuses } }, _sum: { requestedQuantity: true } });
  if (Number(claimed._sum.requestedQuantity || 0) + Number(payload.requestedQuantity) > Number(item.quantity)) throw { status: 409, code: "AFTER_SALES_QUANTITY_EXCEEDED", message: "Sản phẩm này đang có yêu cầu hậu mãi chưa hoàn tất" };
  let serialVerified = false;
  if (payload.serialNumber) {
    const duplicate = await prisma.afterSalesCase.findFirst({ where: { serialNumber: payload.serialNumber, status: { notIn: terminalStatuses } } });
    if (duplicate) throw { status: 409, code: "SERIAL_ALREADY_IN_ACTIVE_CASE", message: "Serial này đang thuộc một yêu cầu hậu mãi chưa hoàn tất" };
    serialVerified = Boolean(await prisma.productSerial.findFirst({ where: { serialNumber: payload.serialNumber, productId: Number(payload.productId), ...(payload.orderItemId ? { orderItemId: Number(payload.orderItemId) } : { posOrderItemId: Number(payload.posOrderItemId) }) } }));
    if (!serialVerified) throw { status: 400, code: "SERIAL_NOT_FOUND", message: "Serial is not registered for this product" };
  }
  const warranty = payload.type === "WARRANTY" ? assertWarranty(item.product, payload.componentType, warrantyStart) : {};
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const lockedClaim = await tx.afterSalesCase.aggregate({ where: { ...itemFilter, status: { notIn: terminalStatuses } }, _sum: { requestedQuantity: true } });
    if (Number(lockedClaim._sum.requestedQuantity || 0) + Number(payload.requestedQuantity) > Number(item.quantity)) throw { status: 409, code: "AFTER_SALES_QUANTITY_EXCEEDED", message: "Sản phẩm này đang có yêu cầu hậu mãi chưa hoàn tất" };
    if (payload.serialNumber) {
      const activeSerial = await tx.afterSalesCase.findFirst({ where: { serialNumber: payload.serialNumber, status: { notIn: terminalStatuses } }, select: { id: true } });
      if (activeSerial) throw { status: 409, code: "SERIAL_ALREADY_IN_ACTIVE_CASE", message: "Serial này đang thuộc một yêu cầu hậu mãi chưa hoàn tất" };
    }
    const assignedTech = payload.type === "WARRANTY" ? await tx.user.findFirst({ where: { status: "ACTIVE", role: { name: "TECHNICAL_STAFF" }, branchStaffs: { some: { branchId } } }, select: { id: true }, orderBy: { id: "asc" } }) : null;
    const initialStatus = payload.type === "WARRANTY" ? "WAITING_FOR_PRODUCT" : "SUBMITTED";
    const created = await tx.afterSalesCase.create({ data: { code: `AS-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ticketId: payload.ticketId, customerId: payload.customerId, branchId, orderId: payload.orderId, posOrderId: payload.posOrderId, orderItemId: payload.orderItemId, posOrderItemId: payload.posOrderItemId, productId: payload.productId, type: payload.type, componentType: payload.componentType, status: initialStatus, requestedQuantity: payload.requestedQuantity, serialNumber: payload.serialNumber, issueCategory: payload.issueCategory, deliveryMethod: payload.deliveryMethod, shippingPayer: payload.shippingPayer, warrantyStartDate: warranty.warrantyStartedAt ? new Date(warranty.warrantyStartedAt) : null, warrantyEndDate: warranty.warrantyExpiresAt ? new Date(warranty.warrantyExpiresAt) : null, warrantyStatus: warranty.warrantyStatus || "UNKNOWN", assignedTechId: assignedTech?.id, reason: payload.reason, inspectionDueAt: addBusinessDays(now, 3), resolutionDueAt: addBusinessDays(now, 13), policySnapshot: { version: "ROBOROCK_VN_2026_07", sourceUrl: "https://roborock.com.vn/pages/chinh-sach-bao-hanh-doi-tra", orderStatus: order.status, purchaseAt: purchaseAt.toISOString(), unitPrice: Number(item.price), capturedAt: now.toISOString(), serialVerified, originalBoxIntact: payload.originalBoxIntact ?? null, sealIntact: payload.sealIntact ?? null, unauthorizedRepair: payload.unauthorizedRepair ?? null, exchangeDays: 15, exchangeExpiresAt: exchangeExpiresAt.toISOString(), requiresExceptionApproval: payload.type === "RETURN", ...warranty }, history: { create: { toStatus: initialStatus, changedBy: Number(userId), note: payload.reason } } }, include: detail });
    if (assignedTech) {
      await tx.notification.create({ data: { userId: assignedTech.id, title: "Yêu cầu bảo hành mới", message: `${created.code} đang chờ tiếp nhận sản phẩm`, entityType: "AFTER_SALES_CASE", entityId: created.id, actionUrl: "/staff/tech-staff" } });
    } else {
      await notifyRole(tx, { roleName: ROLES.TECHNICAL_STAFF, branchId, title: "Yêu cầu bảo hành mới chưa được phân công", message: `${created.code} cần Technical tiếp nhận`, entityType: "AFTER_SALES_CASE", entityId: created.id, actionUrl: "/staff/tech-staff" });
    }
    await tx.auditLog.create({ data: { userId: Number(userId), module: "after_sales", action: "CREATE", description: `Created ${created.code}`, newValue: { id: created.id, status: initialStatus, type: payload.type } } });
    return created;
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
    // Physical receipt must not move a customer-owned product into faulty stock.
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
async function uploadEvidenceImage(userId, id, file) {
  await get(userId, id);
  if (!file?.buffer) throw { status: 400, code: "EVIDENCE_IMAGE_REQUIRED", message: "Evidence image is required" };
  const url = await uploadImage(file.buffer, "roborock/after-sales-evidence");
  return prisma.afterSalesEvidence.create({ data: { caseId: Number(id), type: "TECH_DIAGNOSIS", url, uploadedBy: Number(userId) } });
}
async function listSelf(userId, query = {}) { const rows = await prisma.afterSalesCase.findMany({ where: { customerId: Number(userId), ...(query.status ? { status: query.status } : {}), ...(query.type ? { type: query.type } : {}) }, include: detail, orderBy: { requestedAt: "desc" }, take: Number(query.limit) || 100 }); return attachProducts(rows); }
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
async function getSelf(userId, id) { const row = await prisma.afterSalesCase.findFirst({ where: { id: Number(id), customerId: Number(userId) }, include: detail }); if (!row) throw { status: 404, code: "AFTER_SALES_NOT_FOUND", message: "After-sales case not found" }; return attachProducts(row); }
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

async function warrantyActor(userId, caseId, roles) {
  const scope = await actor(userId);
  if (!roles.includes(scope.role)) throw { status: 403, code: "WARRANTY_ACTION_DENIED", message: "You cannot perform this warranty action" };
  const current = await get(userId, caseId);
  if (current.type !== "WARRANTY") throw { status: 409, code: "NOT_WARRANTY_CASE", message: "This action only applies to warranty cases" };
  if (scope.role === "TECHNICAL_STAFF" && current.assignedTechId && current.assignedTechId !== Number(userId)) throw { status: 403, code: "WARRANTY_NOT_ASSIGNED", message: "Warranty case is assigned to another technician" };
  return current;
}

async function transitionWarranty(tx, current, actorId, status, note, data = {}) {
  const changed = await tx.afterSalesCase.updateMany({ where: { id: current.id, status: current.status, version: current.version }, data: { ...data, status, version: { increment: 1 } } });
  if (changed.count !== 1) throw { status: 409, code: "STALE_WORKFLOW_VERSION", message: "Warranty case was changed by another user" };
  await tx.afterSalesHistory.create({ data: { caseId: current.id, fromStatus: current.status, toStatus: status, changedBy: Number(actorId), note } });
  await tx.auditLog.create({ data: { userId: Number(actorId), module: "warranty", action: "TRANSITION", description: note, oldValue: { status: current.status }, newValue: { status } } });
}

async function notifyCustomer(tx, current, title, message) {
  await tx.notification.create({ data: { userId: current.customerId, title, message, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: `/support/after-sales?id=${current.id}` } });
}

async function receiveWarrantyProduct(userId, id, payload) {
  const current = await warrantyActor(userId, id, ["TECHNICAL_STAFF", "WAREHOUSE_STAFF"]);
  if (!["WAITING_FOR_PRODUCT", "APPROVED_FOR_RECEIPT", "SERIAL_MISMATCH"].includes(current.status)) throw { status: 409, code: "PRODUCT_NOT_EXPECTED", message: "Warranty case is not waiting for product receipt or serial correction" };
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, "PRODUCT_RECEIVED", "Product received and matched to the selected order item", { serialVerification: "MATCHED", receivedCondition: payload.receivedCondition, receivedAccessories: payload.receivedAccessories, handoverImages: payload.handoverImages, receivedAt: new Date(), receivedBy: Number(userId) });
    await notifyCustomer(tx, current, "Chi nhánh đã nhận sản phẩm", "Sản phẩm đã được tiếp nhận và chờ Technical kiểm tra.");
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

async function startWarrantyInspection(userId, id) {
  const current = await warrantyActor(userId, id, ["TECHNICAL_STAFF"]);
  if (!canStartInspection(current)) throw { status: 409, code: "SERIAL_NOT_VERIFIED", message: "Receive the product and verify its serial before inspection" };
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, "TECH_INSPECTING", "Technical inspection started", { assignedTechId: Number(userId) });
    await notifyCustomer(tx, current, "Technical bắt đầu kiểm tra", "Sản phẩm của bạn đang được kiểm tra kỹ thuật.");
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

async function submitWarrantyInspection(userId, id, payload) {
  const current = await warrantyActor(userId, id, ["TECHNICAL_STAFF"]);
  if (!["TECH_INSPECTING", "INSPECTING"].includes(current.status)) throw { status: 409, code: "INSPECTION_NOT_STARTED", message: "Start technical inspection first" };
  let next;
  try { next = resolveInspectionStatus({ result: payload.result, warrantyStatus: current.warrantyStatus, selectedFaultCodes: payload.selectedFaultCodes }); }
  catch (error) { throw { status: 409, code: "INVALID_INSPECTION_RESULT", message: error.message }; }
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, next, payload.inspectionNote, { inspectionChecklist: payload.inspectionChecklist, selectedFaultCodes: payload.selectedFaultCodes, inspectionResult: payload.result, inspectionNote: payload.inspectionNote, inspectedAt: new Date() });
    if (next === "WAITING_REPLACEMENT_APPROVAL") {
      const technical = await tx.user.findUnique({ where: { id: Number(userId) }, select: { fullName: true } });
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: current.branchId,
        title: "Technical đề xuất đổi máy bảo hành",
        message: `${technical?.fullName || "Technical"} đã kiểm tra ${current.code} và kết luận đủ điều kiện đổi máy. Chờ Giám sát chi nhánh duyệt.`,
        entityType: "AFTER_SALES_CASE",
        entityId: current.id,
        actionUrl: "/admin/supervisor",
        metadata: { submittedBy: Number(userId), submittedByRole: ROLES.TECHNICAL_STAFF, fromStatus: current.status, toStatus: next },
      });
      await tx.auditLog.create({ data: { userId: Number(userId), module: "warranty", action: "warranty.replacement_requested", description: `Replacement requested for ${current.code}`, oldValue: { status: current.status }, newValue: { status: next, inspectionResult: payload.result } } });
    }
    const readyMessage = `Sản phẩm của yêu cầu ${current.code} đã sẵn sàng để nhận tại ${current.branch?.name || "chi nhánh tiếp nhận"}${current.branch?.address ? `, ${current.branch.address}` : ""}. Vui lòng kiểm tra sản phẩm trước khi xác nhận đã nhận.`;
    await notifyCustomer(tx, current, next === "READY_TO_RETURN" ? "Sản phẩm đã sẵn sàng bàn giao" : next === "WAITING_CUSTOMER_SUPPLIER_CONFIRMATION" ? "Cần xác nhận gửi nhà cung cấp" : next === "TECHNICAL_REPAIR_REVIEW_REQUIRED" ? "Đã hoàn tất kiểm tra kỹ thuật" : "Đang chờ duyệt đổi máy", next === "READY_TO_RETURN" ? readyMessage : payload.inspectionNote);
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { timeout: 15000 });
}

async function approveWarrantyReplacement(userId, id, payload) {
  const current = await warrantyActor(userId, id, ["STORE_SUPERVISOR"]);
  assertSupervisorReplacementDecision(current, ROLES.STORE_SUPERVISOR);
  const next = payload.approved ? "REPLACEMENT_APPROVED" : "TECH_RECHECK_REQUIRED";
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, next, payload.note, { approvedBy: payload.approved ? Number(userId) : null, approvedAt: payload.approved ? new Date() : null });
    if (payload.approved) {
      const warehouse = await tx.warehouse.findFirst({ where: { branchId: current.branchId }, orderBy: { id: "asc" }, select: { id: true } });
      if (!warehouse) throw { status: 409, code: "BRANCH_WAREHOUSE_NOT_FOUND", message: "Branch has no warehouse for warranty replacement" };
      await tx.faultyProduct.upsert({
        where: { afterSalesCaseId: current.id },
        update: { warehouseId: warehouse.id, productId: current.productId, quantity: current.requestedQuantity, reason: current.inspectionNote || payload.note, ownership: "CUSTOMER", status: "PENDING", resolvedBy: null, resolvedAt: null },
        create: { warehouseId: warehouse.id, productId: current.productId, reportedBy: current.assignedTechId || Number(userId), afterSalesCaseId: current.id, quantity: current.requestedQuantity, serialNumber: current.actualSerialNumber || current.serialNumber, ownership: "CUSTOMER", reason: current.inspectionNote || payload.note, status: "PENDING" },
      });
      await notifyRole(tx, { roleName: ROLES.WAREHOUSE_STAFF, branchId: current.branchId, title: "Yêu cầu xuất máy bảo hành", message: `${current.code} đã được duyệt đổi máy`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/warehouse-staff?section=repairs" });
    } else {
      await tx.faultyProduct.updateMany({ where: { afterSalesCaseId: current.id, status: "PENDING" }, data: { status: "RESOLVED", resolvedBy: Number(userId), resolvedAt: new Date() } });
      if (current.assignedTechId) await notifyUsers(tx, [{ id: current.assignedTechId }], { title: "Yêu cầu đổi máy cần kiểm tra lại", message: `${current.code}: ${payload.note}`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=workflowCenter&domain=afterSales" });
      else await notifyRole(tx, { roleName: ROLES.TECHNICAL_STAFF, branchId: current.branchId, title: "Yêu cầu đổi máy cần kiểm tra lại", message: `${current.code}: ${payload.note}`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=workflowCenter&domain=afterSales" });
    }
    await tx.auditLog.create({ data: { userId: Number(userId), module: "warranty", action: payload.approved ? "warranty.replacement_approved" : "warranty.replacement_rejected", description: payload.note, oldValue: { status: current.status }, newValue: { status: next, caseId: current.id, note: payload.note } } });
    await notifyCustomer(tx, current, payload.approved ? "Đã duyệt đổi máy" : "Technical cần kiểm tra bổ sung", payload.note);
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function supplierConsent(userId, id, payload) {
  const current = await getSelf(userId, id);
  if (current.status !== "WAITING_CUSTOMER_SUPPLIER_CONFIRMATION") throw { status: 409, message: "Case is not waiting for supplier consent" };
  const next = payload.approved ? "WAITING_SUPPLIER_DISPATCH" : "READY_TO_RETURN";
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, next, payload.approved ? "Customer approved supplier return" : "Customer declined supplier return", { customerSupplierConsent: payload.approved });
    if (payload.approved) {
      await tx.customerProductHolding.create({ data: { customerId: current.customerId, afterSalesCaseId: current.id, orderId: current.orderId, orderItemId: current.orderItemId, productId: current.productId, serialNumber: current.actualSerialNumber || current.serialNumber, branchId: current.branchId, receivedBy: current.receivedBy || current.assignedTechId, receivedAt: current.receivedAt || new Date(), externalCondition: current.receivedCondition, customerConsent: true, status: "WAITING_SUPPLIER_DISPATCH" } });
      await notifyRole(tx, { roleName: ROLES.WAREHOUSE_STAFF, branchId: current.branchId, title: "Máy khách chờ gửi nhà cung cấp", message: `${current.code} đã được khách đồng ý gửi NCC`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/warehouse-staff" });
    }
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

async function issueWarrantyReplacement(userId, id, payload) {
  const current = await warrantyActor(userId, id, ["WAREHOUSE_STAFF"]);
  const issuePolicy = assertWarehouseReplacementIssue(current);
  if (issuePolicy.retry) return current;
  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.findFirst({ where: { id: payload.warehouseId, branchId: current.branchId }, select: { id: true } });
    if (!warehouse) throw { status: 403, code: "WARRANTY_WAREHOUSE_SCOPE_DENIED", message: "Replacement warehouse must belong to the warranty case branch" };
    const inventory = await tx.inventory.findUnique({ where: { uq_inventories_wh_prod: { warehouseId: payload.warehouseId, productId: current.productId } } });
    if (!inventory || inventory.availableQuantity < current.requestedQuantity) throw { status: 409, code: "INSUFFICIENT_INVENTORY", message: "Insufficient replacement inventory" };
    const changed = await tx.inventory.updateMany({ where: { id: inventory.id, availableQuantity: { gte: current.requestedQuantity } }, data: { availableQuantity: { decrement: current.requestedQuantity }, faultyQuantity: { increment: current.requestedQuantity } } });
    if (changed.count !== 1) throw { status: 409, code: "INVENTORY_CHANGED", message: "Inventory changed while issuing replacement" };
    const faulty = await tx.faultyProduct.findUnique({ where: { afterSalesCaseId: current.id } });
    if (!faulty || faulty.status !== "PENDING" || faulty.warehouseId !== payload.warehouseId) throw { status: 409, code: "WARRANTY_REPLACEMENT_TASK_INVALID", message: "The approved warehouse replacement task is missing or invalid" };
    await tx.auditLog.create({ data: { userId: Number(userId), module: "warranty", action: "warranty.replacement_started", description: `Warehouse started replacement for ${current.code}`, oldValue: { status: current.status }, newValue: { warehouseId: payload.warehouseId } } });
    await tx.faultyProduct.update({ where: { id: faulty.id }, data: { serialNumber: current.actualSerialNumber || current.serialNumber, ownership: "COMPANY", status: "WARRANTY" } });
    await tx.inventoryTransaction.createMany({ data: [
      { warehouseId: payload.warehouseId, productId: current.productId, type: "CUSTOMER_RETURN_RECEIPT", quantity: current.requestedQuantity, faultyProductId: faulty.id, createdBy: Number(userId) },
      { warehouseId: payload.warehouseId, productId: current.productId, type: "WARRANTY_REPLACEMENT_OUT", quantity: current.requestedQuantity, faultyProductId: faulty.id, createdBy: Number(userId) },
    ] });
    await transitionWarranty(tx, current, userId, "COMPLETED", "Warranty replacement completed", { resolutionType: "REPLACEMENT", resolutionNote: `Đổi sản phẩm bảo hành tại kho #${payload.warehouseId}`, completedBy: Number(userId), completedAt: new Date() });
    await tx.auditLog.create({ data: { userId: Number(userId), module: "warranty", action: "warranty.replacement_completed", description: `Warranty replacement completed for ${current.code}`, oldValue: { status: current.status }, newValue: { status: "COMPLETED", faultyProductId: faulty.id, warehouseId: payload.warehouseId } } });
    await notifyCustomer(tx, current, "Đã hoàn tất đổi máy bảo hành", `${current.code} đã được đổi máy và hoàn tất.`);
    if (current.assignedTechId) await notifyUsers(tx, [{ id: current.assignedTechId }], { title: "Kho đã hoàn tất đổi máy bảo hành", message: `${current.code} đã được kho hoàn tất đổi sản phẩm`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=workflowCenter&domain=afterSales" });
    else await notifyRole(tx, { roleName: ROLES.TECHNICAL_STAFF, branchId: current.branchId, title: "Kho đã hoàn tất đổi máy bảo hành", message: `${current.code} đã được kho hoàn tất đổi sản phẩm`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=workflowCenter&domain=afterSales" });
    await notifyRole(tx, { roleName: ROLES.STORE_SUPERVISOR, branchId: current.branchId, title: "Đã hoàn tất đổi máy bảo hành", message: `${current.code} đã được kho hoàn tất`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/admin/supervisor?section=tickets" });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function externalRepairActor(userId, id, roles) {
  const scope = await actor(userId);
  const current = await warrantyActor(userId, id, roles);
  return { scope, current };
}

async function recordExternalRepairAudit(tx, { userId, action, current, nextStatus, reason, data = {} }) {
  await tx.auditLog.create({ data: { userId: Number(userId), module: "external_repair", action, description: reason || action, oldValue: { ticketId: current.id, branchId: current.branchId, status: current.status }, newValue: { ticketId: current.id, branchId: current.branchId, status: nextStatus, reason: reason || null, ...data } } });
}

async function findProductSupplier(tx, productId) {
  const received = await tx.importReceiptItem.findFirst({ where: { productId: Number(productId), receipt: { status: "POSTED", supplier: { status: "ACTIVE" } } }, orderBy: { id: "desc" }, select: { receipt: { select: { supplier: { select: { id: true, name: true } } } } } });
  if (received?.receipt?.supplier) return received.receipt.supplier;
  const ordered = await tx.purchaseOrderItem.findFirst({ where: { productId: Number(productId), purchaseOrder: { supplier: { status: "ACTIVE" } } }, orderBy: { id: "desc" }, select: { purchaseOrder: { select: { supplier: { select: { id: true, name: true } } } } } });
  return ordered?.purchaseOrder?.supplier || null;
}

async function requestExternalRepair(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.TECHNICAL_STAFF]);
  if (current.externalRepair && current.status === "WAITING_SUPERVISOR_REPAIR_APPROVAL") return current;
  const eligibleStatus = ["READY_TO_RETURN", "TECHNICAL_REPAIR_REVIEW_REQUIRED"].includes(current.status);
  const outOfWarranty = current.warrantyStatus === "EXPIRED" || ["WARRANTY_REJECTED", "OUT_OF_WARRANTY_PAID_REPAIR"].includes(current.inspectionResult);
  if (!eligibleStatus || !outOfWarranty || !current.inspectedAt) throw { status: 409, code: "EXTERNAL_REPAIR_NOT_ELIGIBLE", message: "Technical must finish an out-of-warranty or rejected-warranty inspection first" };
  return prisma.$transaction(async (tx) => {
    const externalRepair = await tx.externalRepairRecord.upsert({
      where: { caseId: current.id },
      update: { outOfWarrantyReason: payload.outOfWarrantyReason, customerRepairConsent: true, estimatedRepairCost: null, repairDescription: current.inspectionNote || payload.outOfWarrantyReason, requestNote: payload.note, requestedById: Number(userId), requestedAt: new Date() },
      create: { caseId: current.id, customerId: current.customerId, orderId: current.orderId, posOrderId: current.posOrderId, productId: current.productId, branchId: current.branchId, technicalInspectionNote: current.inspectionNote, outOfWarrantyReason: payload.outOfWarrantyReason, customerRepairConsent: true, repairDescription: current.inspectionNote || payload.outOfWarrantyReason, requestNote: payload.note, requestedById: Number(userId) },
    });
    await transitionWarranty(tx, current, userId, "WAITING_SUPERVISOR_REPAIR_APPROVAL", payload.note || payload.outOfWarrantyReason);
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.requested", current, nextStatus: "WAITING_SUPERVISOR_REPAIR_APPROVAL", reason: payload.outOfWarrantyReason, data: { externalRepairId: externalRepair.id } });
    await notifyRole(tx, { roleName: ROLES.STORE_SUPERVISOR, branchId: current.branchId, title: "Yêu cầu sửa ngoài bảo hành", message: `Yêu cầu sửa ngoài bảo hành ${current.code} đang chờ bạn kiểm tra.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/admin/supervisor?section=tickets" });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function decideExternalRepair(userId, id, payload, stage) {
  const config = getExternalRepairDecisionConfig(stage);
  const { current } = await externalRepairActor(userId, id, [config.role]);
  const nextStatus = resolveExternalRepairDecision({ stage, role: config.role, status: current.status, approved: payload.approved });
  if (!current.externalRepair) throw { status: 409, code: "EXTERNAL_REPAIR_RECORD_MISSING", message: "External repair record is missing" };
  const now = new Date();
  const decisionData = { [`${config.prefix}Decision`]: payload.approved ? "APPROVED" : "REJECTED", [`${config.prefix}DecisionById`]: Number(userId), [`${config.prefix}DecisionAt`]: now, [`${config.prefix}RejectReason`]: payload.approved ? null : payload.reason };
  return prisma.$transaction(async (tx) => {
    let supplier = null;
    if (stage === "bod" && payload.approved) {
      supplier = await findProductSupplier(tx, current.productId);
      if (!supplier) throw { status: 409, code: "PRODUCT_SUPPLIER_NOT_FOUND", message: "No active supplier history was found for this product" };
    }
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { ...decisionData, ...(supplier ? { supplierId: supplier.id, externalRepairUnitName: supplier.name } : {}) } });
    await transitionWarranty(tx, current, userId, nextStatus, payload.reason);
    await recordExternalRepairAudit(tx, { userId, action: `external_repair.${stage}_${payload.approved ? "approved" : "rejected"}`, current, nextStatus, reason: payload.reason });
    const targetRole = payload.approved ? config.nextRole : config.rejectRole;
    const targetUrl = payload.approved ? config.nextUrl : targetRole === ROLES.TECHNICAL_STAFF ? "/staff/tech-staff?section=quality" : targetRole === ROLES.STORE_SUPERVISOR ? "/admin/supervisor?section=tickets" : "/admin/operations?section=faultyOps";
    await notifyRole(tx, { roleName: targetRole, branchId: current.branchId, title: payload.approved ? "Yêu cầu sửa ngoài bảo hành chờ xử lý" : "Yêu cầu sửa ngoài bảo hành bị trả lại", message: payload.approved ? `Yêu cầu sửa ngoài bảo hành ${current.code} đang chờ ${targetRole === ROLES.OPERATIONS_MANAGER ? "Operations xem xét" : targetRole === ROLES.BOD ? "BOD phê duyệt" : "Technical bàn giao robot cho Warehouse"}.` : `${current.code}: ${payload.reason}`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: targetUrl });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function handoverExternalRepairToWarehouse(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.TECHNICAL_STAFF]);
  const policy = resolveExternalRepairCustodyAction("technicalHandover", current);
  if (policy.retry) return current;
  const handedOverAt = new Date();
  return prisma.$transaction(async (tx) => {
    const supplier = current.externalRepair?.supplierId ? null : await findProductSupplier(tx, current.productId);
    if (!current.externalRepair?.supplierId && !supplier) throw { status: 409, code: "PRODUCT_SUPPLIER_NOT_FOUND", message: "No active supplier history was found for this product" };
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { technicalHandedOverAt: handedOverAt, technicalHandedOverById: Number(userId), technicalHandoverNote: payload.note, currentLocationType: "WAREHOUSE_HANDOVER", ...(supplier ? { supplierId: supplier.id, externalRepairUnitName: supplier.name } : {}) } });
    await transitionWarranty(tx, current, userId, policy.to, payload.note || "Technical handed the customer robot to Warehouse");
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.technical_handed_over", current, nextStatus: policy.to, reason: payload.note, data: { technicalHandedOverAt: handedOverAt } });
    await notifyRole(tx, { roleName: ROLES.WAREHOUSE_STAFF, branchId: current.branchId, title: "Chờ nhận robot từ Technical", message: `${current.code} đã được Technical bàn giao, chờ Warehouse xác nhận nhận robot.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/warehouse-staff?section=repairs" });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function receiveExternalRepairAtWarehouse(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const policy = resolveExternalRepairCustodyAction("warehouseReceive", current);
  if (policy.retry) return current;
  const receivedAt = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { warehouseReceivedAt: receivedAt, warehouseReceivedById: Number(userId), warehouseReceiptNote: payload.note, currentLocationType: "WAREHOUSE_EXTERNAL_REPAIR_AREA" } });
    await transitionWarranty(tx, current, userId, policy.to, payload.note || "Warehouse received the customer robot from Technical");
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.warehouse_received", current, nextStatus: policy.to, reason: payload.note, data: { warehouseReceivedAt: receivedAt } });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function sendExternalRepair(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const actionPolicy = resolveWarehouseExternalRepairAction("send", current);
  if (actionPolicy.retry) return current;
  if (current.externalRepair?.bodDecision !== "APPROVED") throw { status: 409, code: "EXTERNAL_REPAIR_SEND_NOT_ALLOWED", message: "External repair is not approved by BOD" };
  if (!current.externalRepair?.warehouseReceivedAt || !current.externalRepair?.supplierId || !current.externalRepair?.externalRepairUnitName) throw { status: 409, code: "EXTERNAL_REPAIR_SUPPLIER_OR_RECEIPT_MISSING", message: "Warehouse receipt or product supplier is missing" };
  const sentAt = payload.sentExternalAt || new Date();
  return prisma.$transaction(async (tx) => {
    const referenceCode = `EXT-${current.id}-${Date.now()}`;
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { externalRepairReferenceCode: referenceCode, sentExternalAt: sentAt, sentExternalById: Number(userId), sentExternalNote: payload.note, currentLocationType: "PRODUCT_SUPPLIER" } });
    await transitionWarranty(tx, current, userId, "WAITING_EXTERNAL_REPAIR", payload.note || `Sent to ${current.externalRepair.externalRepairUnitName}`);
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.sent", current, nextStatus: "WAITING_EXTERNAL_REPAIR", reason: payload.note, data: { supplierId: current.externalRepair.supplierId, externalRepairUnitName: current.externalRepair.externalRepairUnitName, referenceCode, sentExternalAt: sentAt } });
    if (current.assignedTechId) await notifyUsers(tx, [{ id: current.assignedTechId }], { title: "Robot đã được gửi sửa ngoài", message: `Robot của ticket ${current.code} đã được gửi ra đơn vị sửa ngoài.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=quality" });
    await notifyRole(tx, { roleName: ROLES.STORE_SUPERVISOR, branchId: current.branchId, title: "Robot đã được gửi sửa ngoài", message: `Robot của ticket ${current.code} đã được gửi ra đơn vị sửa ngoài.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/admin/supervisor?section=tickets" });
    await notifyCustomer(tx, current, "Robot đã được gửi sửa ngoài", `Robot của ticket ${current.code} đã được gửi ra đơn vị sửa ngoài.`);
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function returnExternalRepair(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const actionPolicy = resolveWarehouseExternalRepairAction("return", current);
  if (actionPolicy.retry) return current;
  if (!current.externalRepair?.sentExternalAt) throw { status: 409, code: "EXTERNAL_REPAIR_RETURN_NOT_ALLOWED", message: "Robot was not sent" };
  const returnedAt = payload.returnedFromExternalAt || new Date();
  return prisma.$transaction(async (tx) => {
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { returnedFromExternalAt: returnedAt, returnedFromExternalById: Number(userId), externalRepairResult: payload.externalRepairResult, actualRepairCost: payload.actualRepairCost, returnNote: payload.note, pickupReadyAt: returnedAt, currentLocationType: "CUSTOMER_PICKUP_AREA" } });
    await transitionWarranty(tx, current, userId, "WAITING_CUSTOMER_PICKUP", payload.note || payload.externalRepairResult);
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.returned", current, nextStatus: "WAITING_CUSTOMER_PICKUP", reason: payload.note, data: { supplierId: current.externalRepair.supplierId, externalRepairUnitName: current.externalRepair.externalRepairUnitName, returnedFromExternalAt: returnedAt } });
    await notifyCustomer(tx, current, "Robot đã sửa xong", `Robot của bạn đã sửa xong và đang chờ nhận tại ${current.branch?.name || "chi nhánh tiếp nhận"}.`);
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function deliverExternalRepair(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const actionPolicy = resolveWarehouseExternalRepairAction("deliver", current);
  if (actionPolicy.retry) return current;
  if (!current.externalRepair?.pickupReadyAt) throw { status: 409, code: "EXTERNAL_REPAIR_DELIVERY_NOT_ALLOWED", message: "Robot is not ready for customer pickup" };
  const deliveredAt = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { deliveredToCustomerAt: deliveredAt, deliveredById: Number(userId), deliveryNote: payload.note, currentLocationType: "DELIVERED_TO_CUSTOMER" } });
    await transitionWarranty(tx, current, userId, "COMPLETED", payload.note || "External repair robot delivered to customer", { completedBy: Number(userId), completedAt: deliveredAt, resolutionType: "PAID_EXTERNAL_REPAIR", resolutionNote: current.externalRepair.externalRepairResult });
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.customer_delivered", current, nextStatus: "COMPLETED", reason: payload.note, data: { deliveredToCustomerAt: deliveredAt } });
    await notifyCustomer(tx, current, "Yêu cầu sửa chữa đã hoàn thành", `Yêu cầu sửa chữa ${current.code} đã hoàn thành.`);
    if (current.assignedTechId) await notifyUsers(tx, [{ id: current.assignedTechId }], { title: "Đã bàn giao robot cho khách", message: `${current.code} đã hoàn tất và bàn giao cho khách.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=quality" });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function dispatchWarrantySupplier(userId, id, payload) {
  const current = await warrantyActor(userId, id, ["WAREHOUSE_STAFF"]);
  if (current.status !== "WAITING_SUPPLIER_DISPATCH") throw { status: 409, message: "Product is not waiting for supplier dispatch" };
  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.findFirst({ where: { id: payload.supplierId, status: "ACTIVE" }, select: { id: true } });
    if (!supplier) throw { status: 400, code: "SUPPLIER_NOT_ACTIVE", message: "Supplier does not exist or is inactive" };
    const holding = await tx.customerProductHolding.findUnique({ where: { afterSalesCaseId: current.id } });
    if (!holding || holding.supplierReturnRequestId) throw { status: 409, code: "SUPPLIER_RETURN_ALREADY_CREATED", message: "Customer product holding is missing or already linked to a supplier return" };
    const warehouse = await tx.warehouse.findFirst({ where: { branchId: current.branchId }, orderBy: { id: "asc" }, select: { id: true } });
    if (!warehouse) throw { status: 409, code: "BRANCH_WAREHOUSE_NOT_FOUND", message: "Branch has no warehouse for supplier return coordination" };
    const supplierReturn = await tx.supplierReturnCase.create({ data: { code: `SRN-${Date.now()}-${current.id}`, supplierId: supplier.id, warehouseId: warehouse.id, requestedBy: Number(userId), reason: current.inspectionNote || current.reason, note: payload.note, items: { create: { customerProductHoldingId: holding.id, productId: current.productId, quantity: 1 } }, history: { create: { toStatus: "DRAFT", changedBy: Number(userId), note: payload.note || `Created from ${current.code}` } } } });
    await tx.customerProductHolding.update({ where: { id: holding.id }, data: { supplierId: payload.supplierId, supplierReturnRequestId: supplierReturn.id, status: "WAITING_SUPPLIER_DISPATCH" } });
    await tx.afterSalesHistory.create({ data: { caseId: current.id, fromStatus: current.status, toStatus: current.status, changedBy: Number(userId), note: `Supplier return ${supplierReturn.code} created and waiting for Operations/BOD approval` } });
    await tx.auditLog.create({ data: { userId: Number(userId), module: "warranty", action: "CREATE_SUPPLIER_RETURN", description: `Created ${supplierReturn.code} from ${current.code}`, newValue: { supplierReturnId: supplierReturn.id, supplierId: supplier.id } } });
    await notifyCustomer(tx, current, "Đã tạo yêu cầu gửi nhà cung cấp", "Yêu cầu gửi sản phẩm đến nhà cung cấp đã được tạo và đang chờ bộ phận vận hành phê duyệt.");
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

async function confirmWarrantyHandover(userId, id) {
  const current = await getSelf(userId, id);
  if (!["READY_TO_RETURN", "READY_TO_DELIVER_REPLACEMENT"].includes(current.status)) throw { status: 409, message: "Product is not ready for customer handover" };
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, "COMPLETED", "Customer confirmed product handover", { completedBy: Number(userId), completedAt: new Date() });
    await tx.customerProductHolding.updateMany({ where: { afterSalesCaseId: current.id, status: "READY_TO_RETURN" }, data: { status: "RETURNED_TO_CUSTOMER" } });
    await notifyCustomer(tx, current, "Yêu cầu đã hoàn thành", `${current.code} đã hoàn tất sau khi bạn xác nhận nhận sản phẩm.`);
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

export { action, addEvidence, addSelfEvidence, approveWarrantyReplacement, confirmWarrantyHandover, create, createSelf, createReplacement, decideExternalRepair, deliverExternalRepair, dispatchWarrantySupplier, get, getSelf, handoverExternalRepairToWarehouse, issueWarrantyReplacement, list, listSelf, listWarrantyItems, receiveExternalRepairAtWarehouse, receiveWarrantyProduct, refund, requestExternalRepair, returnExternalRepair, sendExternalRepair, startWarrantyInspection, submitWarrantyInspection, supplierConsent, uploadEvidenceImage };
