import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  notifyRole,
  notifyUsers,
} from "@/shared/notifications/operational-notification.repository.js";

import {
  assertExternalRepairSerial,
  getExternalRepairDecisionConfig,
  resolveExternalRepairCustodyAction,
  resolveExternalRepairDecision,
  resolveWarehouseExternalRepairAction,
} from "../domain/external-repair.policy.js";
import { actor, detail } from "./after-sales-query.service.js";
import {
  notifyCustomer,
  transitionWarranty,
  warrantyActor,
} from "./after-sales-warranty.service.js";
import {
  MOCK_PROVIDER,
  completeExternalRepairJob,
  createExternalRepairJob,
  requestExternalRepairQuote,
} from "@/shared/services/external-repair-provider.service.js";
import { recordProductSerialHistory } from "./product-serial-history.service.js";

async function externalRepairActor(userId, id, roles) {
  const scope = await actor(userId);
  const current = await warrantyActor(userId, id, roles);
  return { scope, current };
}

async function recordExternalRepairAudit(tx, { userId, action, current, nextStatus, reason, data = {} }) {
  await tx.auditLog.create({ data: { userId: Number(userId), module: "external_repair", action, description: reason || action, oldValue: { ticketId: current.id, branchId: current.branchId, status: current.status }, newValue: { ticketId: current.id, branchId: current.branchId, status: nextStatus, reason: reason || null, ...data } } });
}

async function requestExternalRepair(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.TECHNICAL_STAFF]);
  if (current.externalRepair && current.status === "WAITING_SUPERVISOR_REPAIR_APPROVAL") return current;
  const eligibleStatus = ["READY_TO_RETURN", "TECHNICAL_REPAIR_REVIEW_REQUIRED"].includes(current.status);
  const outOfWarranty = current.warrantyStatus === "EXPIRED" || ["WARRANTY_REJECTED", "OUT_OF_WARRANTY_PAID_REPAIR"].includes(current.inspectionResult);
  if (!eligibleStatus || !outOfWarranty || !current.inspectedAt) throw { status: 409, code: "EXTERNAL_REPAIR_NOT_ELIGIBLE", message: "Technical must finish an out-of-warranty or rejected-warranty inspection first" };
  const quote = await requestExternalRepairQuote({ caseId: current.id, productId: current.productId, serialNumber: current.actualSerialNumber || current.serialNumber, description: current.inspectionNote || payload.outOfWarrantyReason });
  return prisma.$transaction(async (tx) => {
    const externalRepair = await tx.externalRepairRecord.upsert({
      where: { caseId: current.id },
      update: { outOfWarrantyReason: payload.outOfWarrantyReason, customerRepairConsent: true, estimatedRepairCost: quote.estimatedCost, repairDescription: current.inspectionNote || payload.outOfWarrantyReason, requestNote: payload.note, requestedById: Number(userId), requestedAt: new Date(), providerCode: quote.providerCode, providerStatus: quote.status, providerPayload: quote, externalRepairUnitName: quote.providerName },
      create: { caseId: current.id, customerId: current.customerId, orderId: current.orderId, posOrderId: current.posOrderId, productId: current.productId, branchId: current.branchId, technicalInspectionNote: current.inspectionNote, outOfWarrantyReason: payload.outOfWarrantyReason, customerRepairConsent: true, estimatedRepairCost: quote.estimatedCost, repairDescription: current.inspectionNote || payload.outOfWarrantyReason, requestNote: payload.note, requestedById: Number(userId), providerCode: quote.providerCode, providerStatus: quote.status, providerPayload: quote, externalRepairUnitName: quote.providerName },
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
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { ...decisionData, supplierId: null, providerCode: current.externalRepair?.providerCode || MOCK_PROVIDER.code, externalRepairUnitName: current.externalRepair?.externalRepairUnitName || MOCK_PROVIDER.name } });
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
  const serialNumber = assertExternalRepairSerial({ expectedSerialNumber: current.actualSerialNumber || current.serialNumber || current.productSerial?.serialNumber, receivedSerialNumber: payload.serialNumber });
  const policy = resolveExternalRepairCustodyAction("technicalHandover", current);
  if (policy.retry) return current;
  const handedOverAt = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { technicalHandedOverAt: handedOverAt, technicalHandedOverById: Number(userId), technicalHandoverNote: payload.note, currentLocationType: "WAREHOUSE_HANDOVER", supplierId: null, providerCode: current.externalRepair?.providerCode || MOCK_PROVIDER.code, externalRepairUnitName: current.externalRepair?.externalRepairUnitName || MOCK_PROVIDER.name } });
    await transitionWarranty(tx, current, userId, policy.to, payload.note || "Kỹ thuật viên đã bàn giao sản phẩm của khách cho kho.");
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.technical_handed_over", current, nextStatus: policy.to, reason: payload.note, data: { technicalHandedOverAt: handedOverAt, serialNumber } });
    await recordProductSerialHistory(tx, { current, eventType: "TECHNICAL_HANDOVER", status: policy.to, actorId: userId, description: payload.note || "Technical bàn giao sản phẩm cho Warehouse", metadata: { serialNumber, from: "TECHNICAL", to: "WAREHOUSE_HANDOVER" } });
    await notifyRole(tx, { roleName: ROLES.WAREHOUSE_STAFF, branchId: current.branchId, title: "Chờ gửi robot đến đơn vị sửa chữa", message: `${current.code} đã được Technical bàn giao, chờ Warehouse gửi robot đến dịch vụ sửa chữa mock.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/warehouse-staff?section=repairs&view=externalRepairs" });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function receiveExternalRepairAtWarehouse(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const serialNumber = assertExternalRepairSerial({ expectedSerialNumber: current.actualSerialNumber || current.serialNumber || current.productSerial?.serialNumber, receivedSerialNumber: payload.serialNumber });
  const policy = resolveExternalRepairCustodyAction("warehouseReceive", current);
  if (policy.retry) return current;
  const receivedAt = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { warehouseReceivedAt: receivedAt, warehouseReceivedById: Number(userId), warehouseReceiptNote: payload.note, currentLocationType: "WAREHOUSE_EXTERNAL_REPAIR_AREA" } });
    await transitionWarranty(tx, current, userId, policy.to, payload.note || "Kho đã tiếp nhận sản phẩm của khách từ bộ phận kỹ thuật.");
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.warehouse_received", current, nextStatus: policy.to, reason: payload.note, data: { warehouseReceivedAt: receivedAt, serialNumber } });
    await recordProductSerialHistory(tx, { current, eventType: "WAREHOUSE_RECEIVED", status: policy.to, actorId: userId, description: payload.note || "Warehouse đã nhận sản phẩm từ Technical", metadata: { serialNumber, from: "TECHNICAL", to: "WAREHOUSE_EXTERNAL_REPAIR_AREA" } });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function sendExternalRepair(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const serialNumber = assertExternalRepairSerial({ expectedSerialNumber: current.actualSerialNumber || current.serialNumber || current.productSerial?.serialNumber, receivedSerialNumber: payload.serialNumber });
  const actionPolicy = resolveWarehouseExternalRepairAction("send", current);
  if (actionPolicy.retry) return current;
  if (current.externalRepair?.supervisorDecision !== "APPROVED") throw { status: 409, code: "EXTERNAL_REPAIR_SEND_NOT_ALLOWED", message: "Yêu cầu sửa chữa chưa được Supervisor duyệt" };
  if (!current.externalRepair?.externalRepairUnitName) throw { status: 409, code: "EXTERNAL_REPAIR_PROVIDER_MISSING", message: "External repair provider is missing" };
  const sentAt = payload.sentExternalAt || new Date();
  const providerJob = await createExternalRepairJob({ caseId: current.id, caseCode: current.code, serialNumber: current.actualSerialNumber || current.serialNumber, description: current.externalRepair.repairDescription });
  return prisma.$transaction(async (tx) => {
    const referenceCode = providerJob.jobId;
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { externalRepairReferenceCode: referenceCode, providerCode: providerJob.providerCode, providerJobId: providerJob.jobId, providerStatus: providerJob.status, providerPayload: providerJob, sentExternalAt: sentAt, sentExternalById: Number(userId), sentExternalNote: payload.note, currentLocationType: "EXTERNAL_REPAIR_PROVIDER" } });
    await transitionWarranty(tx, current, userId, "WAITING_EXTERNAL_REPAIR", payload.note || `Đã gửi sản phẩm đến ${current.externalRepair.externalRepairUnitName} để sửa chữa.`);
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.sent", current, nextStatus: "WAITING_EXTERNAL_REPAIR", reason: payload.note, data: { providerCode: providerJob.providerCode, externalRepairUnitName: current.externalRepair.externalRepairUnitName, referenceCode, sentExternalAt: sentAt } });
    await recordProductSerialHistory(tx, { current, eventType: "SENT_TO_EXTERNAL_REPAIR", status: "WAITING_EXTERNAL_REPAIR", actorId: userId, description: payload.note || "Đã gửi sản phẩm đến đơn vị sửa chữa", serviceProvider: current.externalRepair.externalRepairUnitName, metadata: { ...providerJob, serialNumber, from: "WAREHOUSE", to: "EXTERNAL_REPAIR_PROVIDER" } });
    if (current.assignedTechId) await notifyUsers(tx, [{ id: current.assignedTechId }], { title: "Robot đã được gửi sửa ngoài", message: `Robot của ticket ${current.code} đã được gửi ra đơn vị sửa ngoài.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=quality" });
    await notifyRole(tx, { roleName: ROLES.STORE_SUPERVISOR, branchId: current.branchId, title: "Robot đã được gửi sửa ngoài", message: `Robot của ticket ${current.code} đã được gửi ra đơn vị sửa ngoài.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/admin/supervisor?section=tickets" });
    await notifyCustomer(tx, current, "Robot đã được gửi sửa ngoài", `Robot của ticket ${current.code} đã được gửi ra đơn vị sửa ngoài.`);
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function returnExternalRepair(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const serialNumber = assertExternalRepairSerial({ expectedSerialNumber: current.actualSerialNumber || current.serialNumber || current.productSerial?.serialNumber, receivedSerialNumber: payload.serialNumber });
  const actionPolicy = resolveWarehouseExternalRepairAction("return", current);
  if (actionPolicy.retry) return current;
  if (!current.externalRepair?.sentExternalAt) throw { status: 409, code: "EXTERNAL_REPAIR_RETURN_NOT_ALLOWED", message: "Robot was not sent" };
  const returnedAt = payload.returnedFromExternalAt || new Date();
  const providerResult = await completeExternalRepairJob({ jobId: current.externalRepair.providerJobId || current.externalRepair.externalRepairReferenceCode, result: payload.externalRepairResult, actualRepairCost: payload.actualRepairCost });
  return prisma.$transaction(async (tx) => {
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { returnedFromExternalAt: returnedAt, returnedFromExternalById: Number(userId), externalRepairResult: payload.externalRepairResult, actualRepairCost: payload.actualRepairCost, providerStatus: providerResult.status, providerPayload: providerResult, returnNote: payload.note, pickupReadyAt: returnedAt, currentLocationType: "CUSTOMER_PICKUP_AREA" } });
    await transitionWarranty(tx, current, userId, "WAITING_CUSTOMER_PICKUP", payload.note || payload.externalRepairResult);
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.returned", current, nextStatus: "WAITING_CUSTOMER_PICKUP", reason: payload.note, data: { providerCode: current.externalRepair.providerCode, externalRepairUnitName: current.externalRepair.externalRepairUnitName, returnedFromExternalAt: returnedAt } });
    await recordProductSerialHistory(tx, { current, eventType: "RETURNED_FROM_EXTERNAL_REPAIR", status: "WAITING_CUSTOMER_PICKUP", actorId: userId, description: payload.externalRepairResult, serviceProvider: current.externalRepair.externalRepairUnitName, repairCost: payload.actualRepairCost, metadata: { ...providerResult, serialNumber, from: "EXTERNAL_REPAIR_PROVIDER", to: "CUSTOMER_PICKUP_AREA" } });
    await notifyCustomer(tx, current, "Robot đã sửa xong", `Robot của bạn đã sửa xong và đang chờ nhận tại ${current.branch?.name || "chi nhánh tiếp nhận"}.`);
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function deliverExternalRepair(userId, id, payload) {
  const { current } = await externalRepairActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const serialNumber = assertExternalRepairSerial({ expectedSerialNumber: current.actualSerialNumber || current.serialNumber || current.productSerial?.serialNumber, receivedSerialNumber: payload.serialNumber });
  const actionPolicy = resolveWarehouseExternalRepairAction("deliver", current);
  if (actionPolicy.retry) return current;
  if (!current.externalRepair?.pickupReadyAt) throw { status: 409, code: "EXTERNAL_REPAIR_DELIVERY_NOT_ALLOWED", message: "Robot is not ready for customer pickup" };
  const deliveredAt = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.externalRepairRecord.update({ where: { caseId: current.id }, data: { deliveredToCustomerAt: deliveredAt, deliveredById: Number(userId), deliveryNote: payload.note, currentLocationType: "DELIVERED_TO_CUSTOMER" } });
    await transitionWarranty(tx, current, userId, "COMPLETED", payload.note || "Đã bàn giao sản phẩm sửa chữa ngoài bảo hành cho khách hàng.", { completedBy: Number(userId), completedAt: deliveredAt, resolutionType: "PAID_EXTERNAL_REPAIR", resolutionNote: current.externalRepair.externalRepairResult });
    await recordExternalRepairAudit(tx, { userId, action: "external_repair.customer_delivered", current, nextStatus: "COMPLETED", reason: payload.note, data: { deliveredToCustomerAt: deliveredAt, serialNumber } });
    await recordProductSerialHistory(tx, { current, eventType: "DELIVERED_TO_CUSTOMER", status: "COMPLETED", actorId: userId, description: payload.note || "Đã đối chiếu serial và bàn giao sản phẩm cho khách hàng", metadata: { serialNumber, from: "CUSTOMER_PICKUP_AREA", to: "CUSTOMER" } });
    await notifyCustomer(tx, current, "Yêu cầu sửa chữa đã hoàn thành", `Yêu cầu sửa chữa ${current.code} đã hoàn thành.`);
    if (current.assignedTechId) await notifyUsers(tx, [{ id: current.assignedTechId }], { title: "Đã bàn giao robot cho khách", message: `${current.code} đã hoàn tất và bàn giao cho khách.`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=quality" });
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

export {
  decideExternalRepair,
  deliverExternalRepair,
  handoverExternalRepairToWarehouse,
  receiveExternalRepairAtWarehouse,
  requestExternalRepair,
  returnExternalRepair,
  sendExternalRepair,
};

