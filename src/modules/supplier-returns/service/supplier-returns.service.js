import prisma from "@/config/prisma.js";
import { uploadImage } from "@/config/cloudinary.js";
import { ROLES } from "@/shared/constants/roles.js";
import { notifyRole } from "@/shared/notifications/operational-notification.repository.js";
import supplierReturnWorkflow from "../domain/supplier-return.workflow.js";
import { getBranchActorScope as actorScope } from "@/shared/auth/branch-actor-scope.service.js";

const include = { items: { include: { settlements: { orderBy: { createdAt: "asc" } } } }, history: { orderBy: { createdAt: "asc" } }, evidence: { orderBy: { createdAt: "desc" } } };
const reusableSupplierReturnStatuses = ["CANCELLED"];
const returnableFaultyProductWhere = { quantity: { gt: 0 }, status: { not: "RESOLVED" } };
async function withCaseDetails(client, value) {
  const cases = (Array.isArray(value) ? value : [value]).filter(Boolean);
  const productIds = [...new Set(cases.flatMap((row) => (row.items || []).map((item) => item.productId)).filter(Boolean))];
  const faultyProductIds = [...new Set(cases.flatMap((row) => (row.items || []).map((item) => item.faultyProductId)).filter(Boolean))];
  const supplierIds = [...new Set(cases.map((row) => row.supplierId).filter(Boolean))];
  const warehouseIds = [...new Set(cases.map((row) => row.warehouseId).filter(Boolean))];
  const actorIds = [...new Set(cases.flatMap((row) => (row.history || []).map((entry) => entry.changedBy)).filter(Boolean))];
  const [products, faultyProducts, suppliers, warehouses, actors] = await Promise.all([
    productIds.length ? client.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, sku: true, thumbnail: true } }) : [],
    faultyProductIds.length ? client.faultyProduct.findMany({ where: { id: { in: faultyProductIds } }, select: { id: true, reason: true, serialNumber: true, status: true } }) : [],
    supplierIds.length ? client.supplier.findMany({ where: { id: { in: supplierIds } }, select: { id: true, name: true, contactName: true, phone: true } }) : [],
    warehouseIds.length ? client.warehouse.findMany({ where: { id: { in: warehouseIds } }, select: { id: true, name: true, branch: { select: { id: true, name: true } } } }) : [],
    actorIds.length ? client.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, fullName: true, email: true, role: { select: { name: true } } } }) : [],
  ]);
  const productById = new Map(products.map((row) => [row.id, row]));
  const faultyProductById = new Map(faultyProducts.map((row) => [row.id, row]));
  const supplierById = new Map(suppliers.map((row) => [row.id, row]));
  const warehouseById = new Map(warehouses.map((row) => [row.id, row]));
  const actorById = new Map(actors.map((row) => [row.id, row]));
  const detailed = cases.map((row) => ({
    ...row,
    supplier: supplierById.get(row.supplierId) || null,
    warehouse: warehouseById.get(row.warehouseId) || null,
    items: (row.items || []).map((item) => ({ ...item, product: productById.get(item.productId) || null, faultyProduct: faultyProductById.get(item.faultyProductId) || null })),
    history: (row.history || []).map((entry) => ({ ...entry, actor: actorById.get(entry.changedBy) || null })),
  }));
  return Array.isArray(value) ? detailed : detailed[0] || value;
}

async function supplierIdsByProduct(client, productIds, supplierId) {
  if (!productIds.length) return new Map();
  const supplierWhere = { status: "ACTIVE", ...(supplierId ? { id: Number(supplierId) } : {}) };
  const [receivedItems, orderedItems] = await Promise.all([
    client.importReceiptItem.findMany({
      where: { productId: { in: productIds }, receipt: { status: "POSTED", supplier: supplierWhere } },
      select: { productId: true, receipt: { select: { supplierId: true } } },
    }),
    client.purchaseOrderItem.findMany({
      where: { productId: { in: productIds }, purchaseOrder: { supplier: supplierWhere } },
      select: { productId: true, purchaseOrder: { select: { supplierId: true } } },
    }),
  ]);
  const result = new Map();
  for (const item of receivedItems) {
    const suppliers = result.get(item.productId) || new Set();
    suppliers.add(item.receipt.supplierId);
    result.set(item.productId, suppliers);
  }
  for (const item of orderedItems) {
    const suppliers = result.get(item.productId) || new Set();
    suppliers.add(item.purchaseOrder.supplierId);
    result.set(item.productId, suppliers);
  }
  return result;
}

async function list(userId, query = {}) {
  const scope = await actorScope(userId);
  const warehouseIds = scope.branchIds ? (await prisma.warehouse.findMany({ where: { branchId: { in: scope.branchIds } }, select: { id: true } })).map((row) => row.id) : null;
  const rows = await prisma.supplierReturnCase.findMany({ where: { ...(query.status ? { status: query.status } : {}), ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}) }, include, orderBy: { createdAt: "desc" }, take: Number(query.limit) || 100 });
  return withCaseDetails(prisma, rows);
}

async function candidates(userId) {
  const scope = await actorScope(userId);
  const warehouse = await prisma.warehouse.findFirst({
    where: scope.branchIds ? { branchId: { in: scope.branchIds }, type: "BRANCH" } : { type: "BRANCH" },
    select: {
      id: true,
      name: true,
      branch: { select: { id: true, name: true } },
      faultyProducts: {
        where: returnableFaultyProductWhere,
        select: { id: true, quantity: true, reason: true, status: true, product: { select: { id: true, name: true, sku: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { id: "asc" },
  });
  const suppliers = await prisma.supplier.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, name: true, contactName: true, phone: true },
    orderBy: { name: "asc" },
  });
  if (!warehouse) return { warehouse, suppliers };
  const linkedItems = await prisma.supplierReturnItem.findMany({
    where: {
      faultyProductId: { in: warehouse.faultyProducts.map((item) => item.id) },
      case: { status: { notIn: reusableSupplierReturnStatuses } },
    },
    select: { faultyProductId: true },
  });
  const linkedFaultyProductIds = new Set(linkedItems.map((item) => item.faultyProductId));
  const availableFaultyProducts = warehouse.faultyProducts.filter((item) => !linkedFaultyProductIds.has(item.id));
  const productIds = [...new Set(availableFaultyProducts.map((item) => item.product.id))];
  const supplierMap = await supplierIdsByProduct(prisma, productIds);
  return {
    warehouse: {
      ...warehouse,
      faultyProducts: availableFaultyProducts.map((item) => ({
        ...item,
        supplierIds: [...(supplierMap.get(item.product.id) || [])],
      })),
    },
    suppliers,
  };
}

async function get(userId, id) {
  const scope = await actorScope(userId);
  const warehouseIds = scope.branchIds ? (await prisma.warehouse.findMany({ where: { branchId: { in: scope.branchIds } }, select: { id: true } })).map((row) => row.id) : null;
  const result = await prisma.supplierReturnCase.findFirst({ where: { id: Number(id), ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}) }, include });
  if (!result) throw { status: 404, message: "Supplier return not found" };
  return withCaseDetails(prisma, result);
}

async function create(userId, payload) {
  const scope = await actorScope(userId);
  if (!["WAREHOUSE_STAFF", "OPERATIONS_MANAGER", "SYSTEM_ADMIN"].includes(scope.role)) throw { status: 403, message: "Role cannot create supplier return" };
  const warehouse = scope.role === ROLES.WAREHOUSE_STAFF
    ? await prisma.warehouse.findFirst({ where: { branchId: { in: scope.branchIds || [] }, type: "BRANCH" }, orderBy: { id: "asc" } })
    : await prisma.warehouse.findFirst({ where: { id: Number(payload.warehouseId), ...(scope.branchIds ? { branchId: { in: scope.branchIds } } : {}) } });
  if (!warehouse) throw { status: 403, code: "WAREHOUSE_SCOPE_FORBIDDEN", message: "No default branch warehouse is assigned to this user" };
  const warehouseId = warehouse.id;
  return prisma.$transaction(async (tx) => {
    const ids = payload.items.map((item) => Number(item.faultyProductId));
    if (new Set(ids).size !== ids.length) throw { status: 400, code: "DUPLICATE_FAULTY_ITEM", message: "Faulty products must be unique" };
    const faulty = await tx.faultyProduct.findMany({ where: { id: { in: ids }, warehouseId, ...returnableFaultyProductWhere } });
    if (faulty.length !== payload.items.length) throw { status: 409, code: "FAULTY_PRODUCT_NOT_RETURNABLE", message: "Chỉ có thể trả sản phẩm đã được xác nhận lỗi nhà cung cấp và đang nằm trong kho lỗi" };
    const supplier = await tx.supplier.findFirst({ where: { id: Number(payload.supplierId), status: "ACTIVE" }, select: { id: true } });
    if (!supplier) throw { status: 400, code: "SUPPLIER_NOT_ACTIVE", message: "Nhà cung cấp không tồn tại hoặc đã ngừng hoạt động" };
    const supplierMap = await supplierIdsByProduct(tx, [...new Set(faulty.map((item) => item.productId))], supplier.id);
    const mismatched = faulty.find((item) => !supplierMap.get(item.productId)?.has(supplier.id));
    if (mismatched) throw { status: 400, code: "PRODUCT_SUPPLIER_MISMATCH", message: "Có sản phẩm lỗi không thuộc nhà cung cấp đã chọn" };
    const existingItem = await tx.supplierReturnItem.findFirst({
      where: {
        faultyProductId: { in: ids },
        case: { status: { notIn: reusableSupplierReturnStatuses } },
      },
      select: { faultyProductId: true, caseId: true },
    });
    if (existingItem) throw { status: 409, code: "FAULTY_PRODUCT_ALREADY_IN_RETURN", message: "S\u1ea3n ph\u1ea9m l\u1ed7i \u0111\u00e3 thu\u1ed9c m\u1ed9t phi\u1ebfu tr\u1ea3 nh\u00e0 cung c\u1ea5p" };
    for (const request of payload.items) {
      const source = faulty.find((row) => row.id === Number(request.faultyProductId));
      if (Number(request.quantity) > Number(source.quantity)) throw { status: 409, code: "FAULTY_RETURN_QUANTITY_EXCEEDED", message: "S\u1ed1 l\u01b0\u1ee3ng tr\u1ea3 v\u01b0\u1ee3t qu\u00e1 s\u1ed1 l\u01b0\u1ee3ng s\u1ea3n ph\u1ea9m l\u1ed7i" };
    }
    const requestedByProduct = payload.items.reduce((result, request) => {
      const source = faulty.find((row) => row.id === Number(request.faultyProductId));
      result.set(source.productId, Number(result.get(source.productId) || 0) + Number(request.quantity));
      return result;
    }, new Map());
    const inventoryRows = await tx.inventory.findMany({ where: { warehouseId, productId: { in: [...requestedByProduct.keys()] } }, select: { productId: true, faultyQuantity: true } });
    const faultyQuantityByProduct = new Map(inventoryRows.map((row) => [row.productId, Number(row.faultyQuantity)]));
    const unavailableProduct = [...requestedByProduct].find(([productId, quantity]) => Number(faultyQuantityByProduct.get(productId) || 0) < quantity);
    if (unavailableProduct) throw { status: 409, code: "FAULTY_INVENTORY_NOT_READY", message: "Sản phẩm chưa có đủ số lượng trong kho lỗi để tạo phiếu trả nhà cung cấp" };
    const created = await tx.supplierReturnCase.create({ data: { code: `SRN-${Date.now()}`, supplierId: payload.supplierId, warehouseId, requestedBy: Number(userId), reason: payload.reason, note: payload.note, items: { create: payload.items.map((request) => { const source = faulty.find((row) => row.id === Number(request.faultyProductId)); return { faultyProductId: source.id, productId: source.productId, quantity: request.quantity }; }) }, history: { create: { toStatus: "DRAFT", changedBy: Number(userId), note: payload.note } } }, include });
    return withCaseDetails(tx, created);
  }, { isolationLevel: "Serializable" });
}

async function packFaultyItems(tx, supplierReturn, actorId) {
  for (const item of supplierReturn.items) {
    if (!item.faultyProductId || item.customerProductHoldingId) continue;
    const packedMovement = await tx.inventoryTransaction.findFirst({ where: { faultyProductId: item.faultyProductId, type: "SUPPLIER_RETURN" }, select: { id: true } });
    if (packedMovement) continue;
    const faulty = await tx.faultyProduct.findUnique({ where: { id: item.faultyProductId }, select: { id: true, quantity: true } });
    if (!faulty || faulty.quantity < item.quantity) throw { status: 409, code: "FAULTY_STOCK_CHANGED", message: "Số lượng sản phẩm lỗi đã thay đổi, vui lòng làm mới và kiểm tra lại phiếu" };
    const inventory = await tx.inventory.updateMany({ where: { warehouseId: supplierReturn.warehouseId, productId: item.productId, faultyQuantity: { gte: item.quantity } }, data: { faultyQuantity: { decrement: item.quantity } } });
    if (inventory.count !== 1) throw { status: 409, code: "FAULTY_INVENTORY_CHANGED", message: "Số lượng kho lỗi đã thay đổi, vui lòng làm mới và kiểm tra lại phiếu" };
    await tx.faultyProduct.update({
      where: { id: faulty.id },
      data: {
        quantity: { decrement: item.quantity },
        ...(faulty.quantity === item.quantity ? { status: "RESOLVED", resolvedBy: actorId, resolvedAt: new Date() } : {}),
      },
    });
    await tx.inventoryTransaction.create({ data: { warehouseId: supplierReturn.warehouseId, productId: item.productId, type: "SUPPLIER_RETURN", quantity: item.quantity, faultyProductId: faulty.id, createdBy: actorId } });
  }
}

async function shipCustomerItems(tx, supplierReturn, actorId) {
  for (const item of supplierReturn.items) {
    if (!item.customerProductHoldingId) continue;
    const holding = await tx.customerProductHolding.findUnique({ where: { id: item.customerProductHoldingId } });
    if (!holding || holding.status !== "WAITING_SUPPLIER_DISPATCH") throw { status: 409, code: "CUSTOMER_HOLDING_CHANGED", message: "Customer-owned product is no longer ready for supplier shipment" };
    await tx.customerProductHolding.update({ where: { id: holding.id }, data: { status: "SENT_TO_SUPPLIER", sentToSupplierAt: new Date(), sentToSupplierBy: actorId } });
    const afterSalesCase = await tx.afterSalesCase.findUnique({ where: { id: holding.afterSalesCaseId } });
    if (afterSalesCase) {
      await tx.afterSalesCase.update({ where: { id: afterSalesCase.id }, data: { status: "SENT_TO_SUPPLIER", supplierSentAt: new Date(), version: { increment: 1 } } });
      await tx.afterSalesHistory.create({ data: { caseId: afterSalesCase.id, fromStatus: afterSalesCase.status, toStatus: "SENT_TO_SUPPLIER", changedBy: actorId, note: `Shipped in ${supplierReturn.code}` } });
      await tx.notification.create({ data: { userId: afterSalesCase.customerId, title: "S\u1ea3n ph\u1ea9m \u0111\u00e3 g\u1eedi nh\u00e0 cung c\u1ea5p", message: `${afterSalesCase.code} \u0111\u00e3 \u0111\u01b0\u1ee3c g\u1eedi \u0111\u1ebfn nh\u00e0 cung c\u1ea5p.`, entityType: "AFTER_SALES_CASE", entityId: afterSalesCase.id, actionUrl: `/support/after-sales?id=${afterSalesCase.id}` } });
    }
  }
}

function settlementState(lines) {
  const allSettled = lines.every((line) => line.settlements.reduce((sum, row) => sum + row.quantity, 0) >= line.quantity);
  const awaitingReplacement = lines.some((line) => line.settlements.some((row) => row.type === "REPLACEMENT" && row.replacementReceivedQuantity < row.quantity));
  return allSettled ? (awaitingReplacement ? "WAITING_SUPPLIER_RESOLUTION" : "SETTLED") : "PARTIALLY_SETTLED";
}

async function action(userId, id, name, payload = {}) {
  const scope = await actorScope(userId);
  const supplierReturn = await get(userId, id);
  let nextStatus = supplierReturnWorkflow.resolve(name, supplierReturn.status, scope.role);
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.supplierReturnCase.updateMany({ where: { id: supplierReturn.id, status: supplierReturn.status }, data: { status: supplierReturn.status } });
    if (claimed.count !== 1) throw { status: 409, code: "STALE_WORKFLOW_STATE", message: "Supplier return was changed by another user" };
    if (name === "pack") await packFaultyItems(tx, supplierReturn, Number(userId));
    if (name === "ship") {
      await packFaultyItems(tx, supplierReturn, Number(userId));
      await shipCustomerItems(tx, supplierReturn, Number(userId));
    }
    if (name === "settle") {
      const settlements = payload.settlements || [];
      if (!settlements.length) throw { status: 400, code: "SETTLEMENT_ITEMS_INVALID", message: "Settlement rows are required" };
      const requestedByLine = new Map();
      for (const settlement of settlements) {
        const line = supplierReturn.items.find((item) => settlement.faultyProductId ? item.faultyProductId === Number(settlement.faultyProductId) : item.customerProductHoldingId === Number(settlement.customerProductHoldingId));
        const settled = line?.settlements.reduce((sum, row) => sum + Number(row.quantity), 0) || 0;
        const requested = Number(requestedByLine.get(line?.id) || 0) + Number(settlement.quantity);
        if (!line || requested > Number(line.quantity) - settled) throw { status: 409, code: "SETTLEMENT_QUANTITY_EXCEEDED", message: "Settlement quantity exceeds unsettled return quantity" };
        requestedByLine.set(line.id, requested);
        await tx.supplierReturnSettlement.create({ data: { supplierReturnItemId: line.id, type: settlement.type, quantity: Number(settlement.quantity), amount: Number(settlement.amount), referenceCode: settlement.referenceCode, recordedBy: Number(userId) } });
        await tx.supplierReturnItem.update({ where: { id: line.id }, data: { approvedQuantity: { increment: Number(settlement.quantity) }, settlementAmount: { increment: Number(settlement.amount) }, settlementType: settlement.type } });
      }
      const lines = await tx.supplierReturnItem.findMany({ where: { caseId: supplierReturn.id }, include: { settlements: true } });
      nextStatus = settlementState(lines);
    }
    if (name === "receive-replacement") {
      const replacements = payload.replacements || [];
      if (!replacements.length || new Set(replacements.map((row) => Number(row.settlementId))).size !== replacements.length) throw { status: 400, code: "REPLACEMENT_ITEMS_INVALID", message: "Replacement receipts must identify unique settlement rows" };
      for (const replacement of replacements) {
        const settlement = await tx.supplierReturnSettlement.findFirst({ where: { id: Number(replacement.settlementId), type: "REPLACEMENT", item: { caseId: supplierReturn.id } }, include: { item: true } });
        const remaining = settlement ? settlement.quantity - settlement.replacementReceivedQuantity : 0;
        if (!settlement || Number(replacement.quantity) > remaining) throw { status: 409, code: "REPLACEMENT_QUANTITY_EXCEEDED", message: "Replacement receipt exceeds supplier commitment" };
        await tx.supplierReturnSettlement.update({ where: { id: settlement.id }, data: { replacementReceivedQuantity: { increment: Number(replacement.quantity) } } });
        await tx.supplierReturnItem.update({ where: { id: settlement.item.id }, data: { replacementReceivedQuantity: { increment: Number(replacement.quantity) } } });
        if (settlement.item.customerProductHoldingId) {
          const holding = await tx.customerProductHolding.update({ where: { id: settlement.item.customerProductHoldingId }, data: { status: "READY_TO_RETURN" } });
          const afterSalesCase = await tx.afterSalesCase.findUnique({ where: { id: holding.afterSalesCaseId } });
          if (afterSalesCase) {
            await tx.afterSalesCase.update({ where: { id: afterSalesCase.id }, data: { status: "READY_TO_RETURN", version: { increment: 1 } } });
            await tx.afterSalesHistory.create({ data: { caseId: afterSalesCase.id, fromStatus: afterSalesCase.status, toStatus: "READY_TO_RETURN", changedBy: Number(userId), note: `Supplier replacement received in ${supplierReturn.code}` } });
            await tx.notification.create({ data: { userId: afterSalesCase.customerId, title: "Sản phẩm đã sẵn sàng bàn giao", message: `${afterSalesCase.code} đã nhận kết quả thay thế từ nhà cung cấp.`, entityType: "AFTER_SALES_CASE", entityId: afterSalesCase.id, actionUrl: `/support/after-sales?id=${afterSalesCase.id}` } });
          }
        } else {
          await tx.inventory.upsert({ where: { uq_inventories_wh_prod: { warehouseId: supplierReturn.warehouseId, productId: settlement.item.productId } }, update: { availableQuantity: { increment: Number(replacement.quantity) } }, create: { warehouseId: supplierReturn.warehouseId, productId: settlement.item.productId, availableQuantity: Number(replacement.quantity) } });
          await tx.inventoryTransaction.create({ data: { warehouseId: supplierReturn.warehouseId, productId: settlement.item.productId, type: "GOODS_RECEIPT", quantity: Number(replacement.quantity), createdBy: Number(userId) } });
        }
      }
      const lines = await tx.supplierReturnItem.findMany({ where: { caseId: supplierReturn.id }, include: { settlements: true } });
      nextStatus = settlementState(lines);
    }
    await tx.supplierReturnCase.update({ where: { id: supplierReturn.id }, data: { status: nextStatus, supervisorApprovedBy: name === "supervisor-approve" ? Number(userId) : undefined, opsReviewedBy: ["ops-review", "submit-bod"].includes(name) ? Number(userId) : undefined, bodApprovedBy: name === "bod-approve" ? Number(userId) : undefined, packedBy: name === "pack" ? Number(userId) : undefined, shippedBy: name === "ship" ? Number(userId) : undefined, completedBy: name === "complete" ? Number(userId) : undefined, supplierRmaCode: name === "pack" ? supplierReturn.supplierRmaCode || `RMA-${supplierReturn.code}` : undefined, trackingNumber: payload.trackingNumber } });
    await tx.supplierReturnHistory.create({ data: { caseId: supplierReturn.id, fromStatus: supplierReturn.status, toStatus: nextStatus, changedBy: Number(userId), note: payload.note } });
    const warehouse = await tx.warehouse.findUnique({ where: { id: supplierReturn.warehouseId }, select: { branchId: true } });
    const notification = {
      submit: [ROLES.STORE_SUPERVISOR, "Kho đề nghị trả hàng lỗi NCC", `${supplierReturn.code} chờ Supervisor chi nhánh kiểm tra`, "/admin/supervisor?section=approvals&approval-view=supplierReturns"],
      "supervisor-approve": [ROLES.OPERATIONS_MANAGER, "Supervisor đã duyệt trả hàng lỗi", `${supplierReturn.code} chờ Operations tiếp nhận`, "/admin/operations?section=faultyOps"],
      "ops-review": [ROLES.OPERATIONS_MANAGER, "Operations đang kiểm tra hồ sơ trả NCC", `${supplierReturn.code} đã được Operations tiếp nhận`, "/admin/operations?section=faultyOps"],
      "submit-bod": [ROLES.BOD, "Operations trình duyệt trả hàng NCC", `${supplierReturn.code} chờ BOD phê duyệt`, "/admin/bod?section=approvals&approval-view=supplierReturns"],
      "bod-approve": [ROLES.WAREHOUSE_STAFF, "BOD đã duyệt trả hàng NCC", `${supplierReturn.code} đã được duyệt, Warehouse chuẩn bị đóng gói`, "/staff/warehouse-staff?section=repairs&view=supplierReturn&supplier-return=tracking"],
      "supervisor-reject": [ROLES.WAREHOUSE_STAFF, "Supervisor trả lại đề nghị trả NCC", `${supplierReturn.code} cần Warehouse chỉnh sửa`, "/staff/warehouse-staff?section=repairs&view=supplierReturn&supplier-return=tracking"],
      "ops-reject": [ROLES.WAREHOUSE_STAFF, "Operations trả lại hồ sơ trả NCC", `${supplierReturn.code} cần Warehouse chỉnh sửa`, "/staff/warehouse-staff?section=repairs&view=supplierReturn&supplier-return=tracking"],
      "bod-reject": [ROLES.WAREHOUSE_STAFF, "BOD từ chối hồ sơ trả NCC", `${supplierReturn.code} cần Warehouse xem lại`, "/staff/warehouse-staff?section=repairs&view=supplierReturn&supplier-return=tracking"],
    }[name];
    if (notification) await notifyRole(tx, { roleName: notification[0], branchId: warehouse?.branchId, title: notification[1], message: notification[2], entityType: "SUPPLIER_RETURN_CASE", entityId: supplierReturn.id, actionUrl: notification[3], metadata: { action: name, fromStatus: supplierReturn.status, toStatus: nextStatus, changedBy: Number(userId) } });
    const updated = await tx.supplierReturnCase.findUnique({ where: { id: supplierReturn.id }, include });
    return withCaseDetails(tx, updated);
  }, { isolationLevel: "Serializable" });
}

async function addEvidence(userId, id, payload) { await get(userId, id); return prisma.supplierReturnEvidence.create({ data: { caseId: Number(id), type: payload.type, url: payload.url, uploadedBy: Number(userId) } }); }
async function uploadEvidenceImage(userId, id, file) {
  await get(userId, id);
  if (!file?.buffer) throw { status: 400, code: "EVIDENCE_IMAGE_REQUIRED", message: "Evidence image is required" };
  const url = await uploadImage(file.buffer, "roborock/supplier-return-evidence");
  return prisma.supplierReturnEvidence.create({ data: { caseId: Number(id), type: "SUPPLIER_DOCUMENT", url, uploadedBy: Number(userId) } });
}
export { action, addEvidence, candidates, create, get, list, uploadEvidenceImage };
