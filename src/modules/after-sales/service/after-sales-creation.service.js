import prisma from "@/config/prisma.js";
import { uploadImage } from "@/config/cloudinary.js";
import { ROLES } from "@/shared/constants/roles.js";
import { isDeviceCodeForItem } from "@/shared/domain/device-code.js";
import { notifyRole } from "@/shared/notifications/operational-notification.repository.js";

import afterSalesWorkflow from "../domain/after-sales.workflow.js";
import {
  actor,
  detail,
  get,
} from "./after-sales-query.service.js";
import { resolveProductSerial } from "./product-serial-history.service.js";

const terminalStatuses = ["COMPLETED", "REJECTED", "CANCELLED"];;

function addBusinessDays(startAt, days) {
  const result = new Date(startAt);
  let remaining = days;
  while (remaining > 0) { result.setDate(result.getDate() + 1); if (![0, 6].includes(result.getDay())) remaining -= 1; }
  return result;
}

function getMainDeviceWarrantyMonths(item) {
  const value = item?.warrantyMonthsAtPurchase ?? item?.product?.warrantyMonths ?? 24;
  const months = Number(value);
  return Number.isInteger(months) && months >= 0 ? months : 24;
}

function assertWarranty(item, componentType, startAt) {
  const months = componentType === "BATTERY"
    ? 12
    : componentType === "ACCESSORY"
      ? 6
      : getMainDeviceWarrantyMonths(item);
  if (!months) throw { status: 400, code: "WARRANTY_NOT_AVAILABLE", message: "Product has no active warranty policy" };
  const expiresAt = new Date(startAt); expiresAt.setMonth(expiresAt.getMonth() + months);
  return { componentType, warrantyMonths: months, warrantyStartedAt: new Date(startAt).toISOString(), warrantyExpiresAt: expiresAt.toISOString(), warrantyStatus: expiresAt >= new Date() ? "ACTIVE" : "EXPIRED" };
}

async function create(userId, payload) {
  const scope = await actor(userId);
  const isWalkIn = payload.__source === "TECHNICAL_WALK_IN";
  if (scope.role === "CUSTOMER" && Number(payload.customerId) !== Number(userId)) {
    throw { status: 403, code: "PERMISSION_DENIED", message: "Customer can only create an after-sales case for their own account" };
  }
  let branchId; let purchaseBranchId; let item; let order; let itemFilter; let warrantyStart; let sourceType;
  if (payload.orderId) {
    order = await prisma.order.findFirst({ where: { id: Number(payload.orderId), customerId: Number(payload.customerId) }, include: { items: { include: { product: true, serials: true } }, payments: { select: { status: true } } } });
    if (!order || order.status !== "DELIVERED") throw { status: 400, message: "Online order must be delivered" };
    if (!order.payments.some((payment) => ["SUCCEEDED", "PARTIALLY_REFUNDED"].includes(payment.status))) throw { status: 400, code: "ORDER_NOT_PAID", message: "Online order must have a successful payment" };
    item = order.items.find((row) => row.id === Number(payload.orderItemId)); sourceType = "ONLINE"; purchaseBranchId = order.branchId; branchId = isWalkIn ? Number(payload.__assignedBranchId) : order.branchId; itemFilter = { orderItemId: Number(payload.orderItemId) }; warrantyStart = order.deliveredAt || order.updatedAt || order.createdAt;
  } else {
    order = await prisma.posOrder.findFirst({ where: { id: Number(payload.posOrderId), customerId: Number(payload.customerId) }, include: { items: { include: { product: true, serials: true } }, payments: { select: { status: true } } } });
    if (!order || order.status !== "COMPLETED") throw { status: 400, message: "POS order must be completed before after-sales" };
    if (!order.payments.some((payment) => ["SUCCEEDED", "PARTIALLY_REFUNDED"].includes(payment.status))) throw { status: 400, code: "ORDER_NOT_PAID", message: "POS order must have a successful payment" };
    item = order.items.find((row) => row.id === Number(payload.posOrderItemId)); sourceType = "POS"; purchaseBranchId = order.branchId; branchId = isWalkIn ? Number(payload.__assignedBranchId) : order.branchId; itemFilter = { posOrderItemId: Number(payload.posOrderItemId) }; warrantyStart = order.createdAt;
  }
  if (scope.role !== "CUSTOMER" && scope.branches && !scope.branches.includes(Number(branchId))) {
    throw { status: 403, code: "BRANCH_SCOPE_DENIED", message: "Order is outside the staff member's assigned branch" };
  }
  if (!item || Number(item.productId) !== Number(payload.productId)) throw { status: 400, message: "Invalid order item" };
  if (payload.componentType === "MAIN_DEVICE" && Number(payload.requestedQuantity) !== 1) throw { status: 400, code: "MAIN_DEVICE_SINGLE_UNIT_REQUIRED", message: "A main-device case must contain exactly one physical unit" };
  const deviceCode = String(payload.deviceCode || payload.serialNumber || "").trim();
  const needsDeviceCode = payload.componentType === "MAIN_DEVICE" && ["WARRANTY", "EXCHANGE"].includes(payload.type);
  if (needsDeviceCode && !deviceCode) throw { status: 400, code: "DEVICE_CODE_REQUIRED", message: "Vui lòng chọn mã thiết bị cần bảo hành hoặc đổi mới" };
  if (deviceCode && !isDeviceCodeForItem(deviceCode, sourceType, item)) throw { status: 400, code: "DEVICE_CODE_NOT_FOUND", message: "Mã thiết bị không thuộc sản phẩm đã chọn trong đơn hàng" };
  const purchaseAt = new Date(order.createdAt);
  const exchangeExpiresAt = new Date(purchaseAt); exchangeExpiresAt.setDate(exchangeExpiresAt.getDate() + 15);
  if (payload.type === "EXCHANGE" && exchangeExpiresAt < new Date()) throw { status: 400, code: "EXCHANGE_WINDOW_EXPIRED", message: "The 15-day replacement window has expired" };
  if (payload.type === "EXCHANGE" && payload.originalBoxIntact !== true) throw { status: 400, code: "ORIGINAL_BOX_REQUIRED", message: "An intact original box is required for replacement" };
  const activeCase = isWalkIn ? null : await prisma.afterSalesCase.findFirst({ where: { ...itemFilter, status: { notIn: terminalStatuses } }, select: { id: true, code: true }, orderBy: { requestedAt: "desc" } });
  const claimed = await prisma.afterSalesCase.aggregate({ where: { ...itemFilter, status: { notIn: terminalStatuses } }, _sum: { requestedQuantity: true } });
  if (activeCase && (isWalkIn || Number(claimed._sum.requestedQuantity || 0) + Number(payload.requestedQuantity) > Number(item.quantity))) throw { status: 409, code: "AFTER_SALES_ACTIVE_CASE_EXISTS", message: `Sản phẩm đang có phiếu xử lý ${activeCase.code}`, details: { caseId: activeCase.id, caseCode: activeCase.code } };
  if (Number(claimed._sum.requestedQuantity || 0) + Number(payload.requestedQuantity) > Number(item.quantity)) throw { status: 409, code: "AFTER_SALES_QUANTITY_EXCEEDED", message: "Sản phẩm này đang có yêu cầu hậu mãi chưa hoàn tất" };
  if (deviceCode) {
    const duplicate = await prisma.afterSalesCase.findFirst({ where: { serialNumber: deviceCode, status: { notIn: terminalStatuses } } });
    if (duplicate) throw { status: 409, code: "DEVICE_ALREADY_IN_ACTIVE_CASE", message: "Thiết bị này đang thuộc một yêu cầu hậu mãi chưa hoàn tất" };
  }
  const warranty = payload.type === "WARRANTY" ? assertWarranty(item, payload.componentType, warrantyStart) : {};
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const lockedClaim = await tx.afterSalesCase.aggregate({ where: { ...itemFilter, status: { notIn: terminalStatuses } }, _sum: { requestedQuantity: true } });
    if (Number(lockedClaim._sum.requestedQuantity || 0) + Number(payload.requestedQuantity) > Number(item.quantity)) throw { status: 409, code: "AFTER_SALES_QUANTITY_EXCEEDED", message: "Sản phẩm này đang có yêu cầu hậu mãi chưa hoàn tất" };
    if (deviceCode) {
      const activeSerial = await tx.afterSalesCase.findFirst({ where: { serialNumber: deviceCode, status: { notIn: terminalStatuses } }, select: { id: true } });
      if (activeSerial) throw { status: 409, code: "DEVICE_ALREADY_IN_ACTIVE_CASE", message: "Thiết bị này đang thuộc một yêu cầu hậu mãi chưa hoàn tất" };
    }
    const assignedTech = isWalkIn ? { id: Number(payload.__assignedTechId) } : payload.type === "WARRANTY" ? await tx.user.findFirst({ where: { status: "ACTIVE", role: { name: "TECHNICAL_STAFF" }, branchStaffs: { some: { branchId } } }, select: { id: true }, orderBy: { id: "asc" } }) : null;
    const productSerial = await resolveProductSerial(tx, { productId: payload.productId, serialNumber: deviceCode });
    const initialStatus = isWalkIn ? "PRODUCT_RECEIVED" : payload.type === "WARRANTY" ? "WAITING_FOR_PRODUCT" : "SUBMITTED";
    const created = await tx.afterSalesCase.create({ data: {
      code: `AS-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ticketId: payload.ticketId,
      customerId: payload.customerId,
      branchId,
      orderId: payload.orderId,
      posOrderId: payload.posOrderId,
      orderItemId: payload.orderItemId,
      posOrderItemId: payload.posOrderItemId,
      productId: payload.productId,
      type: payload.type,
      componentType: payload.componentType,
      status: initialStatus,
      requestedQuantity: payload.requestedQuantity,
      acceptedQuantity: isWalkIn ? payload.requestedQuantity : 0,
      serialNumber: deviceCode || null,
      actualSerialNumber: isWalkIn ? deviceCode : null,
      productSerialId: productSerial?.id,
      serialVerification: isWalkIn ? "MATCHED" : "PENDING",
      issueCategory: payload.issueCategory,
      deliveryMethod: isWalkIn ? "SELF_DROPOFF" : payload.deliveryMethod,
      shippingPayer: payload.shippingPayer,
      receivedCondition: isWalkIn ? payload.__receivedCondition : undefined,
      receivedAccessories: isWalkIn ? payload.__receivedAccessories : undefined,
      warrantyStartDate: warranty.warrantyStartedAt ? new Date(warranty.warrantyStartedAt) : null,
      warrantyEndDate: warranty.warrantyExpiresAt ? new Date(warranty.warrantyExpiresAt) : null,
      warrantyStatus: warranty.warrantyStatus || "UNKNOWN",
      assignedTechId: assignedTech?.id,
      receivedBy: isWalkIn ? Number(userId) : undefined,
      receivedAt: isWalkIn ? now : undefined,
      reason: payload.reason,
      inspectionDueAt: addBusinessDays(now, 3),
      resolutionDueAt: addBusinessDays(now, 13),
      policySnapshot: {
        version: "ROBOROCK_VN_2026_07",
        sourceUrl: "https://roborock.com.vn/pages/chinh-sach-bao-hanh-doi-tra",
        source: isWalkIn ? "TECHNICAL_WALK_IN" : "CUSTOMER_ONLINE",
        intakeMethod: isWalkIn ? "BRING_TO_BRANCH" : payload.deliveryMethod,
        purchaseBranchId,
        assignedBranchId: branchId,
        createdById: Number(userId),
        receivedByTechnicalId: isWalkIn ? Number(userId) : null,
        intakeNote: isWalkIn ? payload.__intakeNote || null : null,
        orderStatus: order.status,
        purchaseAt: purchaseAt.toISOString(),
        unitPrice: Number(item.price),
        capturedAt: now.toISOString(),
        serialVerified: isWalkIn,
        originalBoxIntact: payload.originalBoxIntact ?? null,
        sealIntact: payload.sealIntact ?? null,
        unauthorizedRepair: payload.unauthorizedRepair ?? null,
        exchangeDays: 15,
        exchangeExpiresAt: exchangeExpiresAt.toISOString(),
        requiresExceptionApproval: payload.type === "RETURN",
        ...warranty,
      },
      history: { create: { toStatus: initialStatus, changedBy: Number(userId), note: isWalkIn ? "Technical tiếp nhận sản phẩm trực tiếp tại chi nhánh" : payload.reason } },
    }, include: detail });
    if (productSerial) {
      await tx.productSerialServiceHistory.create({ data: { productSerialId: productSerial.id, afterSalesCaseId: created.id, eventType: "CASE_CREATED", status: initialStatus, performedBy: Number(userId), description: payload.reason, metadata: { source: isWalkIn ? "TECHNICAL_WALK_IN" : "CUSTOMER_ONLINE" } } });
    }
    if (assignedTech) {
      await tx.notification.create({ data: { userId: assignedTech.id, title: "Yêu cầu bảo hành mới", message: `${created.code} đang chờ tiếp nhận sản phẩm`, entityType: "AFTER_SALES_CASE", entityId: created.id, actionUrl: "/staff/tech-staff?section=quality" } });
    } else {
      await notifyRole(tx, { roleName: ROLES.TECHNICAL_STAFF, branchId, title: "Yêu cầu bảo hành mới chưa được phân công", message: `${created.code} cần Technical tiếp nhận`, entityType: "AFTER_SALES_CASE", entityId: created.id, actionUrl: "/staff/tech-staff?section=quality" });
    }
    await tx.auditLog.create({ data: { userId: Number(userId), module: "after_sales", action: "CREATE", description: `Created ${created.code}`, newValue: { id: created.id, status: initialStatus, type: payload.type, source: isWalkIn ? "TECHNICAL_WALK_IN" : "CUSTOMER_ONLINE" } } });
    if (isWalkIn) await tx.notification.create({ data: { userId: Number(payload.customerId), title: "Chi nhánh đã tiếp nhận sản phẩm", message: `Chi nhánh ${payload.__assignedBranchName} đã tiếp nhận sản phẩm và tạo phiếu ${created.code}.`, entityType: "AFTER_SALES_CASE", entityId: created.id, actionUrl: `/support/after-sales?id=${created.id}` } });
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
async function addEvidence(userId, id, payload) {
  const current = await get(userId, id);
  if (current.type === "WARRANTY") throw { status: 403, code: "WARRANTY_EVIDENCE_READ_ONLY", message: "Chỉ Technical được tải ảnh chứng từ khi tiếp nhận sản phẩm bảo hành" };
  return prisma.afterSalesEvidence.create({ data: { caseId: Number(id), type: payload.type, url: payload.url, uploadedBy: Number(userId) } });
}

async function createSelf(userId, payload) {
  return create(userId, { ...payload, customerId: Number(userId) });
}

export {
  action,
  addEvidence,
  create,
  createSelf,
  refund,
};

