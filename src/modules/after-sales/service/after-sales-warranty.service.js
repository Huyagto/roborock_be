import prisma from "@/config/prisma.js";
import { uploadImage } from "@/config/cloudinary.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  notifyRole,
  notifyUsers,
} from "@/shared/notifications/operational-notification.repository.js";
import {
  reservePosInventory,
} from "@/modules/inventory/repository/inventory-reservation.repository.js";

import {
  canStartInspection,
  resolveInspectionStatus,
} from "../domain/warranty-workflow.policy.js";
import {
  assertSupervisorReplacementDecision,
  assertWarehouseReplacementIssue,
} from "../domain/warranty-replacement.policy.js";
import {
  actor,
  detail,
  get,
  getSelf,
} from "./after-sales-query.service.js";
import { recordProductSerialHistory } from "./product-serial-history.service.js";

async function uploadEvidenceImage(userId, id, file) {
  const current = await warrantyActor(userId, id, [ROLES.TECHNICAL_STAFF]);
  const hasReceiptEvidence = current.evidence?.some((item) => item.type === "RECEIPT_PHOTO");
  const isReceiptStep = ["WAITING_FOR_PRODUCT", "APPROVED_FOR_RECEIPT", "SERIAL_MISMATCH", "PRODUCT_RECEIVED"].includes(current.status);
  const isMissingEvidenceRecovery = ["TECH_INSPECTING", "INSPECTING"].includes(current.status) && !hasReceiptEvidence;
  if (!isReceiptStep && !isMissingEvidenceRecovery) throw { status: 409, code: "RECEIPT_EVIDENCE_WINDOW_CLOSED", message: "Ảnh chứng từ chỉ được tải trong bước tiếp nhận sản phẩm" };
  if (!file?.buffer) throw { status: 400, code: "EVIDENCE_IMAGE_REQUIRED", message: "Evidence image is required" };
  const url = await uploadImage(file.buffer, "roborock/after-sales-evidence");
  return prisma.afterSalesEvidence.create({ data: { caseId: Number(id), type: "RECEIPT_PHOTO", url, uploadedBy: Number(userId) } });
}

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
  await recordProductSerialHistory(tx, { current, eventType: "STATUS_CHANGED", status, actorId, description: note, metadata: { fromStatus: current.status, toStatus: status } });
  await tx.auditLog.create({ data: { userId: Number(actorId), module: "warranty", action: "TRANSITION", description: note, oldValue: { status: current.status }, newValue: { status } } });
}

async function notifyCustomer(tx, current, title, message) {
  await tx.notification.create({ data: { userId: current.customerId, title, message, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: `/support/after-sales?id=${current.id}` } });
}

async function receiveWarrantyProduct(userId, id, payload) {
  const current = await warrantyActor(userId, id, [ROLES.TECHNICAL_STAFF]);
  if (!["WAITING_FOR_PRODUCT", "APPROVED_FOR_RECEIPT", "SERIAL_MISMATCH"].includes(current.status)) throw { status: 409, code: "PRODUCT_NOT_EXPECTED", message: "Warranty case is not waiting for product receipt or serial correction" };
  if (!current.serialNumber || payload.deviceCode !== current.serialNumber) throw { status: 409, code: "DEVICE_CODE_MISMATCH", message: "Mã thiết bị tiếp nhận không khớp với phiếu bảo hành" };
  return prisma.$transaction(async (tx) => {
    const receiptEvidence = await tx.afterSalesEvidence.findMany({
      where: { caseId: current.id, type: "RECEIPT_PHOTO" },
      select: { url: true },
      orderBy: { createdAt: "asc" },
    });
    const handoverImages = [...new Set([
      ...receiptEvidence.map((item) => item.url),
      ...(payload.handoverImages || []),
    ])];
    if (!receiptEvidence.length) throw { status: 400, code: "RECEIPT_EVIDENCE_REQUIRED", message: "Vui lòng tải và lưu ít nhất một ảnh tiếp nhận trước khi xác nhận sản phẩm" };
    await transitionWarranty(tx, current, userId, "PRODUCT_RECEIVED", "Đã tiếp nhận sản phẩm và đối chiếu đúng mã thiết bị đã chọn.", { actualSerialNumber: payload.deviceCode, serialVerification: "MATCHED", receivedCondition: payload.receivedCondition, receivedAccessories: payload.receivedAccessories, handoverImages, receivedAt: new Date(), receivedBy: Number(userId) });
    await notifyCustomer(tx, current, "Chi nhánh đã nhận sản phẩm", "Sản phẩm đã được tiếp nhận và chờ Technical kiểm tra.");
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

async function startWarrantyInspection(userId, id) {
  const current = await warrantyActor(userId, id, ["TECHNICAL_STAFF"]);
  if (!canStartInspection(current)) throw { status: 409, code: "DEVICE_NOT_VERIFIED", message: "Receive the product and verify its device code before inspection" };
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, "TECH_INSPECTING", "Kỹ thuật viên đã bắt đầu kiểm tra sản phẩm.", { assignedTechId: Number(userId) });
    await notifyCustomer(tx, current, "Technical bắt đầu kiểm tra", "Sản phẩm của bạn đang được kiểm tra kỹ thuật.");
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

async function submitWarrantyInspection(userId, id, payload) {
  const current = await warrantyActor(userId, id, ["TECHNICAL_STAFF"]);
  if (!["TECH_INSPECTING", "INSPECTING"].includes(current.status)) throw { status: 409, code: "INSPECTION_NOT_STARTED", message: "Start technical inspection first" };
  if (!current.evidence?.some((item) => item.type === "RECEIPT_PHOTO")) throw { status: 400, code: "RECEIPT_EVIDENCE_REQUIRED", message: "Vui lòng tải và lưu ảnh tiếp nhận trước khi ghi kết luận kiểm tra" };
  let next;
  try { next = resolveInspectionStatus({ result: payload.result, warrantyStatus: current.warrantyStatus, selectedFaultCodes: payload.selectedFaultCodes, causeCode: payload.causeCode }); }
  catch (error) { throw { status: 409, code: "INVALID_INSPECTION_RESULT", message: error.message }; }
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, next, payload.inspectionNote, { inspectionChecklist: payload.inspectionChecklist, selectedFaultCodes: payload.selectedFaultCodes, warrantyCauseCode: payload.causeCode, inspectionResult: payload.result, inspectionNote: payload.inspectionNote, inspectedAt: new Date() });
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
      await tx.auditLog.create({ data: { userId: Number(userId), module: "warranty", action: "warranty.replacement_requested", description: `Đã đề xuất đổi sản phẩm cho hồ sơ ${current.code}.`, oldValue: { status: current.status }, newValue: { status: next, inspectionResult: payload.result } } });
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
    await transitionWarranty(tx, current, userId, next, payload.approved ? "Khách hàng đã đồng ý gửi sản phẩm đến nhà cung cấp." : "Khách hàng đã từ chối gửi sản phẩm đến nhà cung cấp.", { customerSupplierConsent: payload.approved });
    if (payload.approved) {
      await tx.customerProductHolding.create({ data: { customerId: current.customerId, afterSalesCaseId: current.id, orderId: current.orderId, orderItemId: current.orderItemId, productId: current.productId, serialNumber: current.actualSerialNumber || current.serialNumber, branchId: current.branchId, receivedBy: current.receivedBy || current.assignedTechId, receivedAt: current.receivedAt || new Date(), externalCondition: current.receivedCondition, customerConsent: true, status: "WAITING_SUPPLIER_DISPATCH" } });
      await notifyRole(tx, { roleName: ROLES.WAREHOUSE_STAFF, branchId: current.branchId, title: "Máy khách chờ gửi nhà cung cấp", message: `${current.code} đã được khách đồng ý gửi NCC`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/warehouse-staff" });
    }
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

function buildWarrantyReplacementCode(caseId) {
  return "DEV-WTY-" + String(Number(caseId)).padStart(6, "0") + "-01";
}

async function listWarrantyReplacementSerials(userId, id, payload) {
  const current = await warrantyActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const issuePolicy = assertWarehouseReplacementIssue(current);
  const suggestedSerialNumber = buildWarrantyReplacementCode(current.id);
  if (issuePolicy.retry) {
    return {
      serials: current.replacement?.replacementProductSerial ? [current.replacement.replacementProductSerial] : [],
      suggestedSerialNumber: current.replacement?.replacementProductSerial?.serialNumber || suggestedSerialNumber,
      requiredQuantity: Number(current.requestedQuantity || 1),
      originalSerialNumber: current.actualSerialNumber || current.serialNumber || null,
    };
  }
  const warehouse = await prisma.warehouse.findFirst({
    where: { id: payload.warehouseId, branchId: current.branchId },
    select: { id: true },
  });
  if (!warehouse) throw { status: 403, code: "WARRANTY_WAREHOUSE_SCOPE_DENIED", message: "Kho đổi máy phải thuộc đúng chi nhánh của hồ sơ bảo hành." };
  const serials = await prisma.productSerial.findMany({
    where: {
      productId: current.productId,
      lifecycleStatus: "ACTIVE",
      orderItemId: null,
      posOrderItemId: null,
      receiptItem: { is: { receipt: { is: { warehouseId: warehouse.id, status: "POSTED" } } } },
    },
    select: { id: true, serialNumber: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return {
    serials,
    suggestedSerialNumber: serials[0]?.serialNumber || suggestedSerialNumber,
    requiredQuantity: Number(current.requestedQuantity || 1),
    originalSerialNumber: current.actualSerialNumber || current.serialNumber || null,
  };
}

async function issueWarrantyReplacement(userId, id, payload) {
  const current = await warrantyActor(userId, id, [ROLES.WAREHOUSE_STAFF]);
  const issuePolicy = assertWarehouseReplacementIssue(current);
  if (issuePolicy.retry) return current;
  if (Number(current.requestedQuantity || 1) !== 1) {
    throw { status: 409, code: "WARRANTY_REPLACEMENT_QUANTITY_UNSUPPORTED", message: "Mỗi lần đổi bảo hành chỉ xử lý một mã thiết bị." };
  }

  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.findFirst({ where: { id: payload.warehouseId, branchId: current.branchId }, select: { id: true } });
    if (!warehouse) throw { status: 403, code: "WARRANTY_WAREHOUSE_SCOPE_DENIED", message: "Kho đổi máy phải thuộc đúng chi nhánh của hồ sơ bảo hành." };
    const inventory = await tx.inventory.findUnique({ where: { uq_inventories_wh_prod: { warehouseId: warehouse.id, productId: current.productId } } });
    if (!inventory || inventory.availableQuantity < 1) throw { status: 409, code: "INSUFFICIENT_INVENTORY", message: "Kho không đủ sản phẩm để đổi bảo hành." };

    const originalCode = String(current.actualSerialNumber || current.serialNumber || "").trim();
    const originalSerial = current.productSerialId
      ? await tx.productSerial.findFirst({ where: { id: Number(current.productSerialId), productId: current.productId } })
      : await tx.productSerial.findFirst({ where: { serialNumber: originalCode, productId: current.productId } });
    if (!originalSerial) throw { status: 409, code: "ORIGINAL_DEVICE_CODE_NOT_FOUND", message: "Không tìm thấy mã thiết bị cũ của hồ sơ bảo hành." };

    const replacementCode = String(payload.replacementSerialNumber || "").trim();
    if (replacementCode === originalSerial.serialNumber) {
      throw { status: 409, code: "REPLACEMENT_DEVICE_CODE_UNCHANGED", message: "Mã máy mới phải khác mã máy cũ." };
    }
    let replacementSerial = await tx.productSerial.findUnique({
      where: { serialNumber: replacementCode },
      select: {
        id: true,
        serialNumber: true,
        productId: true,
        lifecycleStatus: true,
        orderItemId: true,
        posOrderItemId: true,
        receiptItem: {
          select: {
            receipt: {
              select: {
                warehouseId: true,
                status: true,
              },
            },
          },
        },
      },
    });
    if (replacementSerial) {
      const receipt = replacementSerial.receiptItem?.receipt;
      if (
        Number(replacementSerial.productId) !== Number(current.productId)
        || replacementSerial.lifecycleStatus !== "ACTIVE"
        || replacementSerial.orderItemId
        || replacementSerial.posOrderItemId
        || (receipt && (Number(receipt.warehouseId) !== Number(warehouse.id) || receipt.status !== "POSTED"))
      ) {
        throw { status: 409, code: "REPLACEMENT_DEVICE_CODE_NOT_AVAILABLE", message: "Mã máy mới đã được sử dụng hoặc không thuộc sản phẩm/kho hiện tại." };
      }
    }

    const faulty = await tx.faultyProduct.findUnique({ where: { afterSalesCaseId: current.id } });
    if (!faulty || faulty.status !== "PENDING" || faulty.warehouseId !== warehouse.id) throw { status: 409, code: "WARRANTY_REPLACEMENT_TASK_INVALID", message: "Công việc đổi máy tại kho không còn hợp lệ." };

    const changed = await tx.inventory.updateMany({
      where: { id: inventory.id, availableQuantity: { gte: 1 } },
      data: { availableQuantity: { decrement: 1 }, faultyQuantity: { increment: 1 } },
    });
    if (changed.count !== 1) throw { status: 409, code: "INVENTORY_CHANGED", message: "Tồn kho vừa thay đổi, vui lòng tải lại." };

    await tx.productSerial.update({
      where: { id: originalSerial.id },
      data: { lifecycleStatus: "REPLACED_FAULTY", orderItemId: null, posOrderItemId: null },
    });
    const replacementRelation = current.orderItemId
      ? { orderItemId: current.orderItemId }
      : { posOrderItemId: current.posOrderItemId };
    if (replacementSerial) {
      const claimedSerial = await tx.productSerial.updateMany({
        where: { id: replacementSerial.id, lifecycleStatus: "ACTIVE", orderItemId: null, posOrderItemId: null },
        data: replacementRelation,
      });
      if (claimedSerial.count !== 1) {
        throw { status: 409, code: "REPLACEMENT_DEVICE_CODE_CHANGED", message: "Mã máy mới vừa được sử dụng, vui lòng nhập mã khác." };
      }
    } else {
      replacementSerial = await tx.productSerial.create({
        data: {
          serialNumber: replacementCode,
          productId: current.productId,
          lifecycleStatus: "ACTIVE",
          ...replacementRelation,
        },
        select: { id: true, serialNumber: true },
      });
    }

    await tx.replacementOrderLink.upsert({
      where: { caseId: current.id },
      update: {
        originalProductSerialId: originalSerial.id,
        replacementProductSerialId: replacementSerial.id,
        warehouseId: warehouse.id,
      },
      create: {
        caseId: current.id,
        priceDifference: 0,
        createdBy: Number(userId),
        originalProductSerialId: originalSerial.id,
        replacementProductSerialId: replacementSerial.id,
        warehouseId: warehouse.id,
      },
    });
    await tx.faultyProduct.update({
      where: { id: faulty.id },
      data: { serialNumber: originalSerial.serialNumber, ownership: "COMPANY", status: "WARRANTY" },
    });
    await tx.productSerialServiceHistory.createMany({
      data: [
        {
          productSerialId: originalSerial.id,
          afterSalesCaseId: current.id,
          eventType: "WARRANTY_REPLACED_OUT",
          status: "REPLACED_FAULTY",
          performedBy: Number(userId),
          description: `Thiết bị cũ được thu hồi khi đổi bảo hành sang ${replacementSerial.serialNumber}.`,
          metadata: { replacementProductSerialId: replacementSerial.id, replacementSerialNumber: replacementSerial.serialNumber, warehouseId: warehouse.id },
        },
        {
          productSerialId: replacementSerial.id,
          afterSalesCaseId: current.id,
          eventType: "WARRANTY_REPLACEMENT_ISSUED",
          status: "ACTIVE",
          performedBy: Number(userId),
          description: `Thiết bị được cấp thay thế cho ${originalSerial.serialNumber}.`,
          metadata: { originalProductSerialId: originalSerial.id, originalSerialNumber: originalSerial.serialNumber, warehouseId: warehouse.id },
        },
      ],
    });
    await tx.inventoryTransaction.createMany({ data: [
      { warehouseId: warehouse.id, productId: current.productId, type: "CUSTOMER_RETURN_RECEIPT", quantity: 1, faultyProductId: faulty.id, createdBy: Number(userId) },
      { warehouseId: warehouse.id, productId: current.productId, type: "WARRANTY_REPLACEMENT_OUT", quantity: 1, faultyProductId: faulty.id, createdBy: Number(userId) },
    ] });

    await transitionWarranty(tx, current, userId, "COMPLETED", `Đã đổi máy bảo hành: ${originalSerial.serialNumber} -> ${replacementSerial.serialNumber}.`, {
      resolutionType: "REPLACEMENT",
      resolutionNote: `Máy cũ: ${originalSerial.serialNumber}; máy mới: ${replacementSerial.serialNumber}; kho #${warehouse.id}`,
      completedBy: Number(userId),
      completedAt: new Date(),
    });
    await tx.auditLog.create({
      data: {
        userId: Number(userId),
        module: "warranty",
        action: "warranty.replacement_completed",
        description: `Đã hoàn tất đổi máy bảo hành cho hồ sơ ${current.code}.`,
        oldValue: { status: current.status, serialNumber: originalSerial.serialNumber },
        newValue: { status: "COMPLETED", originalSerialNumber: originalSerial.serialNumber, replacementSerialNumber: replacementSerial.serialNumber, warehouseId: warehouse.id },
      },
    });
    await notifyCustomer(tx, current, "Đã hoàn tất đổi máy bảo hành", `${current.code} đã được đổi sang máy có mã ${replacementSerial.serialNumber}.`);
    if (current.assignedTechId) await notifyUsers(tx, [{ id: current.assignedTechId }], { title: "Kho đã hoàn tất đổi máy bảo hành", message: `${current.code}: ${originalSerial.serialNumber} -> ${replacementSerial.serialNumber}`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=workflowCenter&domain=afterSales" });
    else await notifyRole(tx, { roleName: ROLES.TECHNICAL_STAFF, branchId: current.branchId, title: "Kho đã hoàn tất đổi máy bảo hành", message: `${current.code}: ${originalSerial.serialNumber} -> ${replacementSerial.serialNumber}`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/staff/tech-staff?section=workflowCenter&domain=afterSales" });
    await notifyRole(tx, { roleName: ROLES.STORE_SUPERVISOR, branchId: current.branchId, title: "Đã hoàn tất đổi máy bảo hành", message: `${current.code}: ${originalSerial.serialNumber} -> ${replacementSerial.serialNumber}`, entityType: "AFTER_SALES_CASE", entityId: current.id, actionUrl: "/admin/supervisor?section=tickets" });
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
    const supplierReturn = await tx.supplierReturnCase.create({ data: { code: `SRN-${Date.now()}-${current.id}`, supplierId: supplier.id, warehouseId: warehouse.id, requestedBy: Number(userId), reason: current.inspectionNote || current.reason, note: payload.note, items: { create: { customerProductHoldingId: holding.id, productId: current.productId, quantity: 1 } }, history: { create: { toStatus: "DRAFT", changedBy: Number(userId), note: payload.note || `Được tạo từ hồ sơ ${current.code}.` } } } });
    await tx.customerProductHolding.update({ where: { id: holding.id }, data: { supplierId: payload.supplierId, supplierReturnRequestId: supplierReturn.id, status: "WAITING_SUPPLIER_DISPATCH" } });
    await tx.afterSalesHistory.create({ data: { caseId: current.id, fromStatus: current.status, toStatus: current.status, changedBy: Number(userId), note: `Đã tạo phiếu trả nhà cung cấp ${supplierReturn.code} và đang chờ bộ phận Vận hành/Ban điều hành phê duyệt.` } });
    await tx.auditLog.create({ data: { userId: Number(userId), module: "warranty", action: "CREATE_SUPPLIER_RETURN", description: `Đã tạo phiếu trả nhà cung cấp ${supplierReturn.code} từ hồ sơ ${current.code}.`, newValue: { supplierReturnId: supplierReturn.id, supplierId: supplier.id } } });
    await notifyCustomer(tx, current, "Đã tạo yêu cầu gửi nhà cung cấp", "Yêu cầu gửi sản phẩm đến nhà cung cấp đã được tạo và đang chờ bộ phận vận hành phê duyệt.");
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

async function confirmWarrantyHandover(userId, id) {
  const current = await getSelf(userId, id);
  if (!["READY_TO_RETURN", "READY_TO_DELIVER_REPLACEMENT"].includes(current.status)) throw { status: 409, message: "Product is not ready for customer handover" };
  return prisma.$transaction(async (tx) => {
    await transitionWarranty(tx, current, userId, "COMPLETED", "Khách hàng đã xác nhận nhận sản phẩm.", { completedBy: Number(userId), completedAt: new Date() });
    await tx.customerProductHolding.updateMany({ where: { afterSalesCaseId: current.id, status: "READY_TO_RETURN" }, data: { status: "RETURNED_TO_CUSTOMER" } });
    await notifyCustomer(tx, current, "Yêu cầu đã hoàn thành", `${current.code} đã hoàn tất sau khi bạn xác nhận nhận sản phẩm.`);
    return tx.afterSalesCase.findUnique({ where: { id: current.id }, include: detail });
  });
}

export {
  approveWarrantyReplacement,
  confirmWarrantyHandover,
  createReplacement,
  dispatchWarrantySupplier,
  issueWarrantyReplacement,
  listWarrantyReplacementSerials,
  receiveWarrantyProduct,
  startWarrantyInspection,
  submitWarrantyInspection,
  supplierConsent,
  uploadEvidenceImage,
  warrantyActor,
  transitionWarranty,
  notifyCustomer,
};

