import prisma from "../src/config/prisma.js";

const now = new Date("2026-07-13T08:00:00.000Z");
const day = 24 * 60 * 60 * 1000;

function required(value, label) {
  if (!value) throw new Error(`Missing seed dependency: ${label}`);
  return value;
}

async function ensureFirst(delegate, where, data) {
  const existing = await delegate.findFirst({ where, select: { id: true } });
  return existing
    ? delegate.update({ where: { id: existing.id }, data })
    : delegate.create({ data });
}

async function main() {
  const users = await prisma.user.findMany({ select: { id: true, email: true } });
  const userId = (email) => required(users.find((user) => user.email === email)?.id, email);
  const warehouse = required(await prisma.warehouse.findFirst({
    where: { name: { contains: "Bến Nghé", mode: "insensitive" } },
    include: { branch: true },
  }), "Bến Nghé warehouse");
  const destinationWarehouse = required(await prisma.warehouse.findFirst({
    where: { id: { not: warehouse.id } },
    include: { branch: true },
  }), "destination warehouse");
  const product = required(await prisma.product.findFirst({
    where: { status: "ACTIVE" },
    orderBy: { id: "asc" },
  }), "active product");
  const secondProduct = required(await prisma.product.findFirst({
    where: { status: "ACTIVE", id: { not: product.id } },
    orderBy: { id: "asc" },
  }), "second active product");
  const supplier = required(await prisma.supplier.findFirst({ where: { status: "ACTIVE" } }), "active supplier");
  const deliveredOrder = required(await prisma.order.findFirst({
    where: { items: { some: {} } },
    include: { items: true },
    orderBy: { id: "asc" },
  }), "customer order");
  const customer = required(await prisma.user.findUnique({ where: { id: deliveredOrder.customerId } }), "customer");
  const orderItem = required(deliveredOrder.items[0], "customer order item");

  const actors = {
    warehouse: userId("warehouse@roborock.com"),
    supervisor: userId("supervisor.q1@roborock.com"),
    ops: userId("ops@roborock.com"),
    bod: userId("bod@roborock.com"),
    service: userId("service@roborock.com"),
    tech: userId("tech@roborock.com"),
  };

  const shortageSeeds = [
    ["DEMO-SHORTAGE-STORE", "WAITING_STORE_APPROVAL", "URGENT"],
    ["DEMO-SHORTAGE-OPS", "STORE_APPROVED", "HIGH"],
    ["DEMO-SHORTAGE-SOURCING", "SOURCING", "NORMAL"],
  ];
  for (const [code, status, priority] of shortageSeeds) {
    const request = await prisma.stockShortageRequest.upsert({
      where: { code },
      update: { status, priority, reason: "Dữ liệu demo kiểm tra luồng thiếu hàng", version: { increment: 1 } },
      create: {
        code,
        branchId: warehouse.branchId,
        warehouseId: warehouse.id,
        sourceType: "STOCKTAKING",
        status,
        priority,
        requestedBy: actors.warehouse,
        storeApprovedBy: status === "WAITING_STORE_APPROVAL" ? null : actors.supervisor,
        opsAssignedTo: status === "SOURCING" ? actors.ops : null,
        reason: "Dữ liệu demo kiểm tra luồng thiếu hàng",
        note: code,
        requiredAt: new Date(now.getTime() + 2 * day),
      },
    });
    await prisma.stockShortageItem.upsert({
      where: { uq_shortage_request_product: { shortageRequestId: request.id, productId: product.id } },
      update: { systemQuantitySnapshot: -2, actualQuantitySnapshot: 0, openDemandQuantity: 3, requestedQuantity: 5 },
      create: {
        shortageRequestId: request.id,
        productId: product.id,
        systemQuantitySnapshot: -2,
        actualQuantitySnapshot: 0,
        openDemandQuantity: 3,
        requestedQuantity: 5,
      },
    });
    await ensureFirst(prisma.inventoryAlert, { shortageRequestId: request.id }, {
      warehouseId: warehouse.id,
      productId: product.id,
      shortageRequestId: request.id,
      type: "NEGATIVE_STOCK",
      status: "LINKED_TO_REQUEST",
      detectedQuantity: -2,
      threshold: 3,
      detectedAt: new Date(now.getTime() - day),
    });
  }

  const procurementSeeds = [
    ["DEMO-PROC-SUPERVISOR", "PENDING_SUPERVISOR_APPROVAL"],
    ["DEMO-PROC-OPS-NEW", "SUPERVISOR_APPROVED"],
    ["DEMO-PROC-OPS-REVIEW", "OPS_REVIEWING"],
    ["DEMO-PROC-BOD", "WAITING_BOD_APPROVAL"],
    ["DEMO-PROC-ORDERED", "BOD_APPROVED"],
  ];
  const procurementByMarker = new Map();
  for (const [marker, status] of procurementSeeds) {
    const request = await ensureFirst(prisma.procurementRequest, { note: marker }, {
      warehouseId: warehouse.id,
      supplierId: supplier.id,
      requestedBy: actors.warehouse,
      supervisorApprovedBy: status === "PENDING_SUPERVISOR_APPROVAL" ? null : actors.supervisor,
      opsReviewedBy: status === "PENDING_SUPERVISOR_APPROVAL" ? null : actors.ops,
      bodApprovedBy: status === "BOD_APPROVED" ? actors.bod : null,
      status,
      note: marker,
      sourcingDecision: "SUPPLIER_PURCHASE",
      sourcingJustification: "Tất cả chi nhánh đều thiếu hàng trong dữ liệu demo",
      sourcingSnapshot: { marker, availableAcrossBranches: 0 },
      supervisorApprovedAt: status === "PENDING_SUPERVISOR_APPROVAL" ? null : now,
      opsReviewedAt: status === "PENDING_SUPERVISOR_APPROVAL" ? null : now,
      bodApprovedAt: status === "BOD_APPROVED" ? now : null,
    });
    procurementByMarker.set(marker, request);
    await prisma.procurementRequestItem.upsert({
      where: { uq_procurement_request_product: { requestId: request.id, productId: secondProduct.id } },
      update: { quantity: 8, estimatedImportPrice: 12000000 },
      create: { requestId: request.id, productId: secondProduct.id, quantity: 8, estimatedImportPrice: 12000000 },
    });
  }

  const orderedProcurement = procurementByMarker.get("DEMO-PROC-ORDERED");
  const purchaseOrders = [
    ["DEMO-PO-SENT", "SENT_TO_SUPPLIER", null],
    ["DEMO-PO-CONFIRMED", "SUPPLIER_CONFIRMED", "RB-DEMO-CONFIRMED"],
  ];
  for (let index = 0; index < purchaseOrders.length; index += 1) {
    const [code, status, supplierOrderCode] = purchaseOrders[index];
    const procurement = index === 0
      ? orderedProcurement
      : await ensureFirst(prisma.procurementRequest, { note: `${code}-PROC` }, {
        warehouseId: warehouse.id,
        supplierId: supplier.id,
        requestedBy: actors.warehouse,
        supervisorApprovedBy: actors.supervisor,
        opsReviewedBy: actors.ops,
        bodApprovedBy: actors.bod,
        status: "BOD_APPROVED",
        note: `${code}-PROC`,
        sourcingDecision: "SUPPLIER_PURCHASE",
      });
    await prisma.procurementRequestItem.upsert({
      where: { uq_procurement_request_product: { requestId: procurement.id, productId: secondProduct.id } },
      update: { quantity: 8, estimatedImportPrice: 12000000 },
      create: { requestId: procurement.id, productId: secondProduct.id, quantity: 8, estimatedImportPrice: 12000000 },
    });
    const purchaseOrder = await prisma.purchaseOrder.upsert({
      where: { code },
      update: { status, supplierOrderCode, expectedAt: new Date(now.getTime() + 5 * day) },
      create: {
        code,
        procurementRequestId: procurement.id,
        supplierId: supplier.id,
        warehouseId: warehouse.id,
        status,
        orderedBy: actors.bod,
        supplierOrderCode,
        orderedAt: now,
        confirmedAt: status === "SUPPLIER_CONFIRMED" ? now : null,
        expectedAt: new Date(now.getTime() + 5 * day),
        note: `${code} - dữ liệu demo`,
      },
    });
    await prisma.purchaseOrderItem.upsert({
      where: { uq_purchase_order_product: { purchaseOrderId: purchaseOrder.id, productId: secondProduct.id } },
      update: { orderedQuantity: 8, unitPrice: 12000000 },
      create: { purchaseOrderId: purchaseOrder.id, productId: secondProduct.id, orderedQuantity: 8, unitPrice: 12000000 },
    });
  }

  const afterSalesSeeds = [
    ["DEMO-AS-SERVICE", "RETURN", "SUBMITTED", null, null],
    ["DEMO-AS-RECEIVE", "EXCHANGE", "APPROVED_FOR_RECEIPT", actors.service, null],
    ["DEMO-AS-TECH", "WARRANTY", "PRODUCT_RECEIVED", actors.service, actors.tech],
    ["DEMO-AS-INSPECT", "WARRANTY", "INSPECTING", actors.service, actors.tech],
    ["DEMO-AS-HANDOVER", "WARRANTY", "READY_FOR_HANDOVER", actors.service, actors.tech],
  ];
  const afterSalesCases = [];
  for (const [code, type, status, assignedServiceId, assignedTechId] of afterSalesSeeds) {
    const afterSalesCase = await prisma.afterSalesCase.upsert({
      where: { code },
      update: { status, assignedServiceId, assignedTechId, reason: "Dữ liệu demo kiểm tra bảo hành đổi trả" },
      create: {
        code,
        customerId: customer.id,
        branchId: warehouse.branchId,
        orderId: deliveredOrder.id,
        orderItemId: orderItem.id,
        productId: orderItem.productId,
        type,
        status,
        requestedQuantity: 1,
        acceptedQuantity: status === "SUBMITTED" ? 0 : 1,
        serialNumber: `SERIAL-${code}`,
        reason: "Dữ liệu demo kiểm tra bảo hành đổi trả",
        policySnapshot: { source: "Roborock Vietnam", demo: true },
        assignedServiceId,
        assignedTechId,
        approvedBy: status === "SUBMITTED" ? null : actors.supervisor,
        receivedBy: ["PRODUCT_RECEIVED", "INSPECTING", "READY_FOR_HANDOVER"].includes(status) ? actors.warehouse : null,
        resolutionType: status === "READY_FOR_HANDOVER" ? "REPAIR" : null,
        requestedAt: new Date(now.getTime() - 3 * day),
        approvedAt: status === "SUBMITTED" ? null : new Date(now.getTime() - 2 * day),
        receivedAt: ["PRODUCT_RECEIVED", "INSPECTING", "READY_FOR_HANDOVER"].includes(status) ? new Date(now.getTime() - day) : null,
      },
    });
    afterSalesCases.push(afterSalesCase);
    await ensureFirst(prisma.afterSalesHistory, { caseId: afterSalesCase.id, toStatus: status }, {
      caseId: afterSalesCase.id,
      fromStatus: null,
      toStatus: status,
      changedBy: assignedTechId || assignedServiceId || customer.id,
      note: `Seed ${code}`,
      metadata: { demo: true },
    });
  }

  const faultySeeds = ["PENDING", "REPAIRING", "WARRANTY", "WARRANTY", "WARRANTY"];
  const faultyProducts = [];
  for (let index = 0; index < faultySeeds.length; index += 1) {
    const marker = `DEMO-FAULTY-${index + 1}`;
    const faulty = await ensureFirst(prisma.faultyProduct, { reason: marker }, {
      warehouseId: warehouse.id,
      productId: index < 2 ? product.id : secondProduct.id,
      reportedBy: actors.warehouse,
      quantity: 1,
      afterSalesCaseId: index < afterSalesCases.length ? afterSalesCases[index].id : null,
      reason: marker,
      status: faultySeeds[index],
    });
    faultyProducts.push(faulty);
  }
  await ensureFirst(prisma.diagnosticResult, { issue: "DEMO-DIAGNOSTIC-TECH" }, {
    faultyProductId: faultyProducts[2].id,
    technicianId: actors.tech,
    issue: "DEMO-DIAGNOSTIC-TECH",
    actionTaken: "Đã kiểm tra motor và cảm biến; chờ linh kiện thay thế.",
    status: "COMPLETED",
  });
  const supplierReturnSeeds = [
    ["DEMO-SR-OPS", "SUBMITTED_TO_OPS", 2],
    ["DEMO-SR-BOD", "WAITING_BOD_APPROVAL", 3],
    ["DEMO-SR-PACK", "READY_TO_PACK", 4],
  ];
  for (const [code, status, faultyIndex] of supplierReturnSeeds) {
    const supplierReturn = await prisma.supplierReturnCase.upsert({
      where: { code },
      update: { status, reason: "Hàng lỗi demo cần trả nhà cung cấp" },
      create: {
        code,
        supplierId: supplier.id,
        warehouseId: warehouse.id,
        status,
        requestedBy: actors.warehouse,
        opsReviewedBy: status === "SUBMITTED_TO_OPS" ? null : actors.ops,
        bodApprovedBy: status === "READY_TO_PACK" ? actors.bod : null,
        reason: "Hàng lỗi demo cần trả nhà cung cấp",
        note: code,
      },
    });
    const faulty = faultyProducts[faultyIndex];
    await prisma.supplierReturnItem.upsert({
      where: { uq_supplier_return_faulty: { caseId: supplierReturn.id, faultyProductId: faulty.id } },
      update: { quantity: 1, approvedQuantity: status === "READY_TO_PACK" ? 1 : 0 },
      create: {
        caseId: supplierReturn.id,
        faultyProductId: faulty.id,
        productId: faulty.productId,
        quantity: 1,
        approvedQuantity: status === "READY_TO_PACK" ? 1 : 0,
      },
    });
  }

  const transferSeeds = [
    ["DEMO-TRANSFER-SUPERVISOR", "PENDING"],
    ["DEMO-TRANSFER-OPS", "APPROVED"],
    ["DEMO-TRANSFER-PICK", "SOURCE_WAREHOUSE_PICKING"],
    ["DEMO-TRANSFER-RECEIVE", "DISPATCHED"],
  ];
  for (const [note, status] of transferSeeds) {
    const transfer = await ensureFirst(prisma.transferRequest, { note }, {
      fromWarehouseId: warehouse.id,
      toWarehouseId: destinationWarehouse.id,
      requestedBy: actors.warehouse,
      approvedBy: status === "PENDING" ? null : actors.supervisor,
      status,
      note,
      dispatchedBy: status === "DISPATCHED" ? actors.warehouse : null,
      dispatchedAt: status === "DISPATCHED" ? now : null,
    });
    await prisma.transferRequestItem.upsert({
      where: { uq_transfer_product: { requestId: transfer.id, productId: product.id } },
      update: { quantity: 2, approvedQuantity: status === "PENDING" ? 0 : 2, dispatchedQuantity: status === "DISPATCHED" ? 2 : 0 },
      create: {
        requestId: transfer.id,
        productId: product.id,
        quantity: 2,
        approvedQuantity: status === "PENDING" ? 0 : 2,
        dispatchedQuantity: status === "DISPATCHED" ? 2 : 0,
        committedQuantity: status === "APPROVED" || status === "SOURCE_WAREHOUSE_PICKING" ? 2 : 0,
      },
    });
  }

  const stocktakingSeeds = [
    ["DEMO-STOCKTAKE-DRAFT", "DRAFT", 0],
    ["DEMO-STOCKTAKE-REVIEW", "SUBMITTED", -3],
    ["DEMO-STOCKTAKE-RECOUNT", "RECOUNT_REQUIRED", -1],
  ];
  for (const [note, status, difference] of stocktakingSeeds) {
    const stocktaking = await ensureFirst(prisma.stocktaking, { note }, {
      warehouseId: warehouse.id,
      createdBy: actors.warehouse,
      status,
      note,
      submittedAt: status === "DRAFT" ? null : now,
    });
    const inventory = await prisma.inventory.findUnique({
      where: { uq_inventories_wh_prod: { warehouseId: warehouse.id, productId: product.id } },
    });
    const systemQuantity = Number(inventory?.availableQuantity || 0);
    await prisma.stocktakingItem.upsert({
      where: { uq_stocktaking_product: { stocktakingId: stocktaking.id, productId: product.id } },
      update: { systemQuantity, actualQuantity: systemQuantity + difference },
      create: { stocktakingId: stocktaking.id, productId: product.id, systemQuantity, actualQuantity: systemQuantity + difference },
    });
  }

  const notificationSeeds = [
    [actors.supervisor, "DEMO · Có yêu cầu thiếu hàng chờ duyệt"],
    [actors.ops, "DEMO · Có điều phối và yêu cầu nhập cần xử lý"],
    [actors.bod, "DEMO · Có procurement và trả NCC chờ phê duyệt"],
    [actors.service, "DEMO · Có hồ sơ hậu mãi mới"],
    [actors.warehouse, "DEMO · Có hàng cần nhận và kiểm kê"],
    [actors.tech, "DEMO · Có sản phẩm cần chẩn đoán"],
  ];
  for (const [recipientId, title] of notificationSeeds) {
    await ensureFirst(prisma.notification, { userId: recipientId, title }, {
      userId: recipientId,
      title,
      message: "Thông báo seed dùng để kiểm tra dữ liệu đúng role và đúng màn hình.",
      isRead: false,
      createdAt: now,
    });
  }

  console.log("Workflow demo seed completed", {
    shortages: shortageSeeds.length,
    procurement: procurementSeeds.length,
    purchaseOrders: purchaseOrders.length,
    afterSales: afterSalesSeeds.length,
    faultyProducts: faultyProducts.length,
    supplierReturns: supplierReturnSeeds.length,
    transfers: transferSeeds.length,
    stocktakings: stocktakingSeeds.length,
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
