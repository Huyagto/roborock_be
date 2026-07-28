import prisma from "@/config/prisma.js";

const MARKER = "GIAHUY-DEMO";
const now = new Date();
const day = 24 * 60 * 60 * 1000;
const activeStart = new Date(now.getTime() - 120 * day);
const activeEnd = new Date(now.getTime() + 610 * day);
const expiredStart = new Date(now.getTime() - 1100 * day);
const expiredEnd = new Date(now.getTime() - 370 * day);
const receiptUrl = "https://res.cloudinary.com/demo/image/upload/v1/giahuy-demo/receipt.jpg";

function requireValue(value, label) {
  if (!value) throw new Error(`Missing demo dependency: ${label}`);
  return value;
}

async function userByEmail(email) {
  return requireValue(
    await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, fullName: true },
    }),
    email,
  );
}

async function ensureOrder({ code, customerId, branchId, product, deliveredAt, serialNumber }) {
  const totalAmount = Number(product.priceOnline || product.pricePos || 0);
  const order = await prisma.order.upsert({
    where: { code },
    update: {
      customerId,
      branchId,
      status: "DELIVERED",
      totalAmount,
      shippingFee: 0,
      deliveredAt,
      confirmedAt: deliveredAt,
      packedAt: deliveredAt,
      shippedAt: deliveredAt,
      note: `${MARKER}: order for ${serialNumber}`,
    },
    create: {
      code,
      customerId,
      branchId,
      shippingAddress: "12 Nguyễn Huệ, Bến Nghé, Quận 1, TP.HCM",
      paymentMethod: "COD",
      status: "DELIVERED",
      totalAmount,
      shippingFee: 0,
      confirmedAt: deliveredAt,
      packedAt: deliveredAt,
      shippedAt: deliveredAt,
      deliveredAt,
      note: `${MARKER}: order for ${serialNumber}`,
    },
  });

  let item = await prisma.orderItem.findFirst({
    where: { orderId: order.id, productId: product.id },
    orderBy: { id: "asc" },
  });
  if (!item) {
    item = await prisma.orderItem.create({
      data: {
        orderId: order.id,
        productId: product.id,
        quantity: 1,
        price: totalAmount,
        proposedQuantity: 1,
        allocatedQuantity: 1,
      },
    });
  } else {
    item = await prisma.orderItem.update({
      where: { id: item.id },
      data: {
        quantity: 1,
        price: totalAmount,
        proposedQuantity: 1,
        allocatedQuantity: 1,
      },
    });
  }

  await prisma.productSerial.upsert({
    where: { serialNumber },
    update: { productId: product.id, orderItemId: item.id, posOrderItemId: null },
    create: { serialNumber, productId: product.id, orderItemId: item.id },
  });
  return { order, item };
}

async function ensureEvidence(caseId, uploadedBy) {
  const existing = await prisma.afterSalesEvidence.findFirst({
    where: { caseId, type: "RECEIPT_PHOTO", url: receiptUrl },
    select: { id: true },
  });
  if (!existing) {
    await prisma.afterSalesEvidence.create({
      data: { caseId, type: "RECEIPT_PHOTO", url: receiptUrl, uploadedBy },
    });
  }
}

async function ensureHistory(caseId, status, changedBy) {
  const existing = await prisma.afterSalesHistory.findFirst({
    where: { caseId, toStatus: status, note: { startsWith: MARKER } },
    select: { id: true },
  });
  if (!existing) {
    await prisma.afterSalesHistory.create({
      data: {
        caseId,
        fromStatus: null,
        toStatus: status,
        changedBy,
        note: `${MARKER}: prepared at ${status}`,
        metadata: { demo: true, owner: "GiaHuy" },
      },
    });
  }
}

async function ensureWarrantyCase({
  code,
  status,
  product,
  customer,
  branch,
  tech,
  supervisor,
  warehouse,
  coverage = "ACTIVE",
  inspectionResult = null,
  withFaultyTask = false,
}) {
  const serialNumber = `DEV-GH-${code.replaceAll("-", "").slice(-18)}`;
  const deliveredAt = coverage === "ACTIVE" ? activeStart : expiredStart;
  const { order, item } = await ensureOrder({
    code: `GH-${code.slice(-24)}`.slice(0, 32),
    customerId: customer.id,
    branchId: branch.id,
    product,
    deliveredAt,
    serialNumber,
  });
  const progressed = !["WAITING_FOR_PRODUCT", "APPROVED_FOR_RECEIPT"].includes(status);
  const inspected = ![
    "WAITING_FOR_PRODUCT",
    "APPROVED_FOR_RECEIPT",
    "PRODUCT_RECEIVED",
  ].includes(status);
  const approved = [
    "REPLACEMENT_APPROVED",
    "READY_TO_DELIVER_REPLACEMENT",
    "COMPLETED",
  ].includes(status);

  const caseRow = await prisma.afterSalesCase.upsert({
    where: { code },
    update: {
      customerId: customer.id,
      branchId: branch.id,
      orderId: order.id,
      orderItemId: item.id,
      posOrderId: null,
      posOrderItemId: null,
      productId: product.id,
      type: "WARRANTY",
      status,
      requestedQuantity: 1,
      acceptedQuantity: progressed ? 1 : 0,
      serialNumber,
      actualSerialNumber: progressed ? serialNumber : null,
      serialVerification: progressed ? "MATCHED" : "PENDING",
      warrantyStartDate: coverage === "ACTIVE" ? activeStart : expiredStart,
      warrantyEndDate: coverage === "ACTIVE" ? activeEnd : expiredEnd,
      warrantyStatus: coverage,
      issueCategory: "Không lên nguồn",
      deliveryMethod: "SELF_DROPOFF",
      receivedCondition: progressed ? "Máy nguyên vẹn, có dấu hiệu không lên nguồn" : null,
      receivedAccessories: progressed ? ["Robot", "Dock", "Dây nguồn"] : undefined,
      handoverImages: progressed ? [receiptUrl] : undefined,
      inspectionChecklist: inspected ? ["Ngoại quan", "Nguồn điện", "Pin"] : undefined,
      selectedFaultCodes: inspected ? ["Không lên nguồn"] : undefined,
      inspectionResult,
      inspectionNote: inspected ? `${MARKER}: Technical đã kiểm tra để demo workflow` : null,
      inspectedAt: inspected ? new Date(now.getTime() - day) : null,
      assignedTechId: progressed ? tech.id : null,
      approvedBy: approved ? supervisor.id : null,
      receivedBy: progressed ? tech.id : null,
      approvedAt: approved ? new Date(now.getTime() - 12 * 60 * 60 * 1000) : null,
      receivedAt: progressed ? new Date(now.getTime() - 2 * day) : null,
      completedAt: status === "COMPLETED" ? now : null,
      reason: `${MARKER}: ${code}`,
      policySnapshot: { demo: true, owner: "GiaHuy", version: 1 },
      version: 1,
    },
    create: {
      code,
      customerId: customer.id,
      branchId: branch.id,
      orderId: order.id,
      orderItemId: item.id,
      productId: product.id,
      type: "WARRANTY",
      status,
      requestedQuantity: 1,
      acceptedQuantity: progressed ? 1 : 0,
      serialNumber,
      actualSerialNumber: progressed ? serialNumber : null,
      serialVerification: progressed ? "MATCHED" : "PENDING",
      warrantyStartDate: coverage === "ACTIVE" ? activeStart : expiredStart,
      warrantyEndDate: coverage === "ACTIVE" ? activeEnd : expiredEnd,
      warrantyStatus: coverage,
      issueCategory: "Không lên nguồn",
      deliveryMethod: "SELF_DROPOFF",
      receivedCondition: progressed ? "Máy nguyên vẹn, có dấu hiệu không lên nguồn" : null,
      receivedAccessories: progressed ? ["Robot", "Dock", "Dây nguồn"] : undefined,
      handoverImages: progressed ? [receiptUrl] : undefined,
      inspectionChecklist: inspected ? ["Ngoại quan", "Nguồn điện", "Pin"] : undefined,
      selectedFaultCodes: inspected ? ["Không lên nguồn"] : undefined,
      inspectionResult,
      inspectionNote: inspected ? `${MARKER}: Technical đã kiểm tra để demo workflow` : null,
      inspectedAt: inspected ? new Date(now.getTime() - day) : null,
      assignedTechId: progressed ? tech.id : null,
      approvedBy: approved ? supervisor.id : null,
      receivedBy: progressed ? tech.id : null,
      approvedAt: approved ? new Date(now.getTime() - 12 * 60 * 60 * 1000) : null,
      receivedAt: progressed ? new Date(now.getTime() - 2 * day) : null,
      reason: `${MARKER}: ${code}`,
      policySnapshot: { demo: true, owner: "GiaHuy", version: 1 },
    },
  });

  if (progressed) await ensureEvidence(caseRow.id, tech.id);
  await ensureHistory(caseRow.id, status, progressed ? tech.id : customer.id);

  if (withFaultyTask) {
    await prisma.faultyProduct.upsert({
      where: { afterSalesCaseId: caseRow.id },
      update: {
        warehouseId: warehouse.id,
        productId: product.id,
        reportedBy: tech.id,
        quantity: 1,
        reason: `${MARKER}: approved replacement task`,
        serialNumber,
        ownership: "CUSTOMER",
        status: "PENDING",
        resolvedBy: null,
        resolvedAt: null,
      },
      create: {
        warehouseId: warehouse.id,
        productId: product.id,
        reportedBy: tech.id,
        quantity: 1,
        afterSalesCaseId: caseRow.id,
        reason: `${MARKER}: approved replacement task`,
        serialNumber,
        ownership: "CUSTOMER",
        status: "PENDING",
      },
    });
  }

  return caseRow;
}

async function ensureExternalRecord(caseRow, stage, actors, supplier) {
  const configs = {
    supervisor: {},
    operations: {
      supervisorDecision: "APPROVED",
      supervisorDecisionById: actors.supervisor.id,
      supervisorDecisionAt: new Date(now.getTime() - 3 * day),
    },
    bod: {
      supervisorDecision: "APPROVED",
      supervisorDecisionById: actors.supervisor.id,
      supervisorDecisionAt: new Date(now.getTime() - 4 * day),
      operationsDecision: "APPROVED",
      operationsDecisionById: actors.ops.id,
      operationsDecisionAt: new Date(now.getTime() - 3 * day),
    },
    handover: {
      supervisorDecision: "APPROVED",
      supervisorDecisionById: actors.supervisor.id,
      supervisorDecisionAt: new Date(now.getTime() - 5 * day),
      operationsDecision: "APPROVED",
      operationsDecisionById: actors.ops.id,
      operationsDecisionAt: new Date(now.getTime() - 4 * day),
      bodDecision: "APPROVED",
      bodDecisionById: actors.bod.id,
      bodDecisionAt: new Date(now.getTime() - 3 * day),
    },
    send: {
      supervisorDecision: "APPROVED",
      supervisorDecisionById: actors.supervisor.id,
      supervisorDecisionAt: new Date(now.getTime() - 6 * day),
      operationsDecision: "APPROVED",
      operationsDecisionById: actors.ops.id,
      operationsDecisionAt: new Date(now.getTime() - 5 * day),
      bodDecision: "APPROVED",
      bodDecisionById: actors.bod.id,
      bodDecisionAt: new Date(now.getTime() - 4 * day),
      technicalHandedOverAt: new Date(now.getTime() - 2 * day),
      technicalHandedOverById: actors.tech.id,
      technicalHandoverNote: `${MARKER}: Technical đã bàn giao`,
      currentLocationType: "WAREHOUSE_EXTERNAL_REPAIR_AREA",
    },
    return: {
      supervisorDecision: "APPROVED",
      supervisorDecisionById: actors.supervisor.id,
      operationsDecision: "APPROVED",
      operationsDecisionById: actors.ops.id,
      bodDecision: "APPROVED",
      bodDecisionById: actors.bod.id,
      technicalHandedOverAt: new Date(now.getTime() - 7 * day),
      technicalHandedOverById: actors.tech.id,
      sentExternalAt: new Date(now.getTime() - 5 * day),
      sentExternalById: actors.warehouseUser.id,
      externalRepairReferenceCode: `GH-EXT-${caseRow.id}`,
      currentLocationType: "EXTERNAL_REPAIR_UNIT",
    },
    deliver: {
      supervisorDecision: "APPROVED",
      supervisorDecisionById: actors.supervisor.id,
      operationsDecision: "APPROVED",
      operationsDecisionById: actors.ops.id,
      bodDecision: "APPROVED",
      bodDecisionById: actors.bod.id,
      technicalHandedOverAt: new Date(now.getTime() - 9 * day),
      technicalHandedOverById: actors.tech.id,
      sentExternalAt: new Date(now.getTime() - 7 * day),
      sentExternalById: actors.warehouseUser.id,
      returnedFromExternalAt: new Date(now.getTime() - day),
      returnedFromExternalById: actors.warehouseUser.id,
      externalRepairReferenceCode: `GH-EXT-${caseRow.id}`,
      externalRepairResult: "Đã thay motor và kiểm tra hoàn tất",
      pickupReadyAt: new Date(now.getTime() - day),
      currentLocationType: "BRANCH_CUSTOMER_PICKUP",
    },
  };
  const stageData = configs[stage] || {};
  const base = {
    customerId: caseRow.customerId,
    orderId: caseRow.orderId,
    posOrderId: caseRow.posOrderId,
    productId: caseRow.productId,
    branchId: caseRow.branchId,
    technicalInspectionNote: `${MARKER}: máy hết bảo hành, cần sửa ngoài`,
    outOfWarrantyReason: "Đã hết thời hạn bảo hành",
    customerRepairConsent: true,
    estimatedRepairCost: 850000,
    repairDescription: "Kiểm tra motor, thay linh kiện hỏng và chạy kiểm thử sau sửa chữa",
    requestNote: `${MARKER}: external repair`,
    requestedById: actors.tech.id,
    requestedAt: new Date(now.getTime() - 10 * day),
    supplierId: supplier.id,
    externalRepairUnitName: supplier.name,
  };
  return prisma.externalRepairRecord.upsert({
    where: { caseId: caseRow.id },
    update: { ...base, ...stageData },
    create: { caseId: caseRow.id, ...base, ...stageData },
  });
}

async function ensureTicket({ subject, status, type, customer, branch, service, tech, product, order }) {
  const existing = await prisma.customerTicket.findFirst({ where: { subject }, select: { id: true } });
  const data = {
    customerId: customer.id,
    branchId: branch.id,
    orderId: order?.id,
    productId: product.id,
    assignedServiceId: service.id,
    assignedTechId: status === "TECH_REVIEWING" ? tech.id : null,
    type,
    status,
    subject,
    message: `${MARKER}: khách phản ánh robot không quay về dock và cần được hỗ trợ.`,
    source: "giahuy-demo-seed",
    metadata: { demo: true, owner: "GiaHuy" },
  };
  return existing
    ? prisma.customerTicket.update({ where: { id: existing.id }, data })
    : prisma.customerTicket.create({ data });
}

async function ensureAudit(userId, action, description) {
  const existed = await prisma.auditLog.findFirst({
    where: { userId, module: "giahuy_demo", action, description },
    select: { id: true },
  });
  if (!existed) {
    await prisma.auditLog.create({
      data: {
        userId,
        module: "giahuy_demo",
        action,
        description,
        newValue: { demo: true, owner: "GiaHuy" },
      },
    });
  }
}

async function main() {
  const actors = {
    pm: await userByEmail("pm@roborock.com"),
    ops: await userByEmail("ops@roborock.com"),
    bod: await userByEmail("bod@roborock.com"),
    supervisor: await userByEmail("supervisor.q1@roborock.com"),
    pos: await userByEmail("pos.q1@roborock.com"),
    service: await userByEmail("service@roborock.com"),
    warehouseUser: await userByEmail("warehouse.q1@roborock.com"),
    tech: await userByEmail("tech@roborock.com"),
    customer: await userByEmail("customer1@gmail.com"),
  };
  const branch = requireValue(
    await prisma.branch.findFirst({
      where: { id: 1, status: "ACTIVE" },
      include: { warehouses: { orderBy: { id: "asc" }, take: 1 } },
    }),
    "active branch 1",
  );
  const warehouse = requireValue(branch.warehouses[0], "branch 1 warehouse");
  const products = await prisma.product.findMany({
    where: { status: "ACTIVE", displayStatus: "ACTIVE", deletedAt: null },
    orderBy: { id: "asc" },
    take: 20,
  });
  if (products.length < 12) throw new Error("Need at least 12 active products for isolated demo cases");
  const supplier = requireValue(
    await prisma.supplier.findFirst({ where: { status: "ACTIVE" }, orderBy: { id: "asc" } }),
    "active supplier",
  );

  // Catalog/CMS: one clearly marked hidden product and inventory for the public products.
  const category = requireValue(
    await prisma.category.findFirst({ where: { status: "PUBLISHED" }, orderBy: { id: "asc" } }),
    "published category",
  );
  await prisma.product.upsert({
    where: { slug: "giahuy-demo-hidden-product" },
    update: {
      categoryId: category.id,
      name: "GIAHUY DEMO - Sản phẩm đang ẩn",
      sku: "GH-DEMO-HIDDEN",
      status: "TEMPORARILY_HIDDEN",
      displayStatus: "INACTIVE",
      deletedAt: null,
      priceOnline: 9990000,
      pricePos: 9990000,
    },
    create: {
      categoryId: category.id,
      name: "GIAHUY DEMO - Sản phẩm đang ẩn",
      slug: "giahuy-demo-hidden-product",
      sku: "GH-DEMO-HIDDEN",
      brand: "Roborock",
      shortDescription: "Dữ liệu demo CMS: sản phẩm này không được xuất hiện ở catalog khách hàng.",
      status: "TEMPORARILY_HIDDEN",
      displayStatus: "INACTIVE",
      priceOnline: 9990000,
      pricePos: 9990000,
      warrantyMonths: 24,
    },
  });

  for (const [index, product] of products.slice(0, 12).entries()) {
    await prisma.inventory.upsert({
      where: { uq_inventories_wh_prod: { warehouseId: warehouse.id, productId: product.id } },
      update: {
        availableQuantity: index === 0 ? 30 : 40,
      },
      create: {
        warehouseId: warehouse.id,
        productId: product.id,
        availableQuantity: index === 0 ? 8 : 20,
        reservedQuantity: 0,
        faultyQuantity: 0,
        inTransitQuantity: 0,
      },
    });
  }

  const receiveCase = await ensureWarrantyCase({
    code: "GH-DEMO-WARRANTY-RECEIVE",
    status: "WAITING_FOR_PRODUCT",
    product: products[0],
    customer: actors.customer,
    branch,
    tech: actors.tech,
    supervisor: actors.supervisor,
    warehouse,
  });
  // Pre-create a receipt photo so the demo can immediately confirm receipt.
  await ensureEvidence(receiveCase.id, actors.tech.id);

  const approveCase = await ensureWarrantyCase({
    code: "GH-DEMO-WARRANTY-APPROVE",
    status: "WAITING_REPLACEMENT_APPROVAL",
    product: products[1],
    customer: actors.customer,
    branch,
    tech: actors.tech,
    supervisor: actors.supervisor,
    warehouse,
    inspectionResult: "WARRANTY_ELIGIBLE",
  });
  const issueCase = await ensureWarrantyCase({
    code: "GH-DEMO-WARRANTY-ISSUE",
    status: "REPLACEMENT_APPROVED",
    product: products[2],
    customer: actors.customer,
    branch,
    tech: actors.tech,
    supervisor: actors.supervisor,
    warehouse,
    inspectionResult: "WARRANTY_ELIGIBLE",
    withFaultyTask: true,
  });
  const returnInspectionCase = await ensureWarrantyCase({
    code: "GH-DEMO-WARRANTY-RETURN",
    status: "TECH_INSPECTING",
    product: products[3],
    customer: actors.customer,
    branch,
    tech: actors.tech,
    supervisor: actors.supervisor,
    warehouse,
  });
  const handoverCase = await ensureWarrantyCase({
    code: "GH-DEMO-WARRANTY-HANDOVER",
    status: "READY_TO_RETURN",
    product: products[4],
    customer: actors.customer,
    branch,
    tech: actors.tech,
    supervisor: actors.supervisor,
    warehouse,
    inspectionResult: "NO_FAULT_FOUND",
  });

  const externalStages = [
    ["GH-DEMO-EXT-REQUEST", "TECHNICAL_REPAIR_REVIEW_REQUIRED", null],
    ["GH-DEMO-EXT-SUPERVISOR", "WAITING_SUPERVISOR_REPAIR_APPROVAL", "supervisor"],
    ["GH-DEMO-EXT-OPERATIONS", "WAITING_OPERATIONS_REPAIR_APPROVAL", "operations"],
    ["GH-DEMO-EXT-BOD", "WAITING_BOD_REPAIR_APPROVAL", "bod"],
    ["GH-DEMO-EXT-HANDOVER", "WAITING_TECH_HANDOVER_TO_WAREHOUSE", "handover"],
    ["GH-DEMO-EXT-SEND", "WAITING_WAREHOUSE_EXTERNAL_SEND", "send"],
    ["GH-DEMO-EXT-RETURN", "WAITING_EXTERNAL_REPAIR", "return"],
    ["GH-DEMO-EXT-DELIVER", "WAITING_CUSTOMER_PICKUP", "deliver"],
  ];
  const externalCases = [];
  for (const [index, [code, status, stage]] of externalStages.entries()) {
    const caseRow = await ensureWarrantyCase({
      code,
      status,
      product: products[5 + (index % 7)],
      customer: actors.customer,
      branch,
      tech: actors.tech,
      supervisor: actors.supervisor,
      warehouse,
      coverage: "EXPIRED",
      inspectionResult: "OUT_OF_WARRANTY_PAID_REPAIR",
    });
    if (stage) await ensureExternalRecord(caseRow, stage, actors, supplier);
    externalCases.push(caseRow);
  }

  const supportOrder = await prisma.order.findUnique({
    where: { code: `GH-${"GH-DEMO-WARRANTY-RECEIVE".slice(-24)}`.slice(0, 32) },
  });
  await ensureTicket({
    subject: "GIAHUY DEMO - Khiếu nại đang chờ Customer Service",
    status: "OPEN",
    type: "COMPLAINT",
    customer: actors.customer,
    branch,
    service: actors.service,
    tech: actors.tech,
    product: products[0],
    order: supportOrder,
  });
  await ensureTicket({
    subject: "GIAHUY DEMO - Ticket đã chuyển Technical",
    status: "TECH_REVIEWING",
    type: "PRODUCT_FAULT",
    customer: actors.customer,
    branch,
    service: actors.service,
    tech: actors.tech,
    product: products[1],
    order: supportOrder,
  });

  // Historical data for report screens. It does not reserve or mutate stock.
  const reportPos = await prisma.posOrder.findFirst({
    where: { note: `${MARKER}: historical completed POS order` },
    select: { id: true },
  });
  if (reportPos) {
    await prisma.posOrder.update({
      where: { id: reportPos.id },
      data: { status: "COMPLETED", totalAmount: Number(products[0].pricePos), customerId: actors.customer.id },
    });
  } else {
    await prisma.posOrder.create({
      data: {
        branchId: branch.id,
        staffId: actors.pos.id,
        customerId: actors.customer.id,
        totalAmount: Number(products[0].pricePos),
        paymentMethod: "CASH",
        status: "COMPLETED",
        note: `${MARKER}: historical completed POS order`,
        items: {
          create: {
            productId: products[0].id,
            quantity: 1,
            price: Number(products[0].pricePos),
          },
        },
      },
    });
  }

  await ensureAudit(actors.pm.id, "catalog.prepared", `${MARKER}: catalog and hidden product prepared`);
  await ensureAudit(actors.pos.id, "pos.prepared", `${MARKER}: POS inventory prepared`);
  await ensureAudit(actors.tech.id, "warranty.prepared", `${MARKER}: warranty cases prepared`);
  await ensureAudit(actors.ops.id, "external_repair.prepared", `${MARKER}: external repair cases prepared`);

  const summary = {
    catalog: {
      publicProducts: products.slice(0, 3).map((item) => ({ id: item.id, name: item.name })),
      hiddenSlug: "giahuy-demo-hidden-product",
      posInventoryProduct: products[0].name,
      posInventoryQuantity: 30,
    },
    supportTickets: 2,
    warrantyCases: [receiveCase.code, approveCase.code, issueCase.code, returnInspectionCase.code, handoverCase.code],
    externalRepairCases: externalCases.map((item) => `${item.code}:${item.status}`),
    accounts: {
      password: "123456",
      customer: actors.customer.email,
      productManager: actors.pm.email,
      pos: actors.pos.email,
      service: actors.service.email,
      technical: actors.tech.email,
      supervisor: actors.supervisor.email,
      warehouse: actors.warehouseUser.email,
      operations: actors.ops.email,
      bod: actors.bod.email,
    },
  };
  console.log(JSON.stringify(summary, null, 2));
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
