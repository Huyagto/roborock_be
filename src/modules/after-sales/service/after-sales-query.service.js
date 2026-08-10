import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { listDeviceUnits } from "@/shared/domain/device-code.js";

import { buildWarrantyCoverage } from "../domain/warranty-coverage.js";
import { EXTERNAL_REPAIR_VISIBLE_STATUSES } from "../domain/external-repair.policy.js";

const detail = { history: { orderBy: { createdAt: "asc" } }, refunds: { orderBy: { createdAt: "desc" } }, evidence: { orderBy: { createdAt: "desc" } }, replacement: { include: { originalProductSerial: { select: { id: true, serialNumber: true } }, replacementProductSerial: { select: { id: true, serialNumber: true } }, warehouse: { select: { id: true, name: true } } } }, faultyProduct: true, externalRepair: true, productSerial: { include: { serviceHistory: { orderBy: { occurredAt: "desc" } } } } };;
const historyDetail = { history: { orderBy: { createdAt: "asc" } } };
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
    prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, code: true, createdAt: true, branch: { select: { id: true, name: true } } } }),
    prisma.posOrder.findMany({ where: { id: { in: posOrderIds } }, select: { id: true, createdAt: true, branch: { select: { id: true, name: true } } } }),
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
    deviceCode: row.serialNumber || null,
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
      { status: "WAITING_WAREHOUSE_EXTERNAL_SEND" },
    ] };
  }
  const statuses = EXTERNAL_REPAIR_VISIBLE_STATUSES[scope.role];
  return statuses ? { externalRepair: { isNot: null }, status: { in: statuses } } : { externalRepair: { isNot: null } };
}
function externalRepairHistoryWhere(scope, userId) {
  const actorId = Number(userId);
  if (scope.role === ROLES.STORE_SUPERVISOR) return { externalRepair: { is: { supervisorDecisionById: actorId } } };
  if (scope.role === ROLES.OPERATIONS_MANAGER) return { externalRepair: { is: { operationsDecisionById: actorId } } };
  if (scope.role === ROLES.BOD) return { externalRepair: { is: { bodDecisionById: actorId } } };
  if (scope.role === ROLES.WAREHOUSE_STAFF) return { externalRepair: { is: { OR: [
    { warehouseReceivedById: actorId },
    { sentExternalById: actorId },
    { returnedFromExternalById: actorId },
    { deliveredById: actorId },
  ] } } };
  return { id: -1 };
}
function warrantyReplacementHistoryWhere(scope, userId) {
  const actorId = Number(userId);
  if (scope.role === ROLES.STORE_SUPERVISOR) return { type: "WARRANTY", history: { some: { changedBy: actorId, fromStatus: "WAITING_REPLACEMENT_APPROVAL", toStatus: { in: ["REPLACEMENT_APPROVED", "TECH_RECHECK_REQUIRED"] } } } };
  if (scope.role === ROLES.WAREHOUSE_STAFF) return { type: "WARRANTY", status: "COMPLETED", resolutionType: "REPLACEMENT", completedBy: actorId };
  return { id: -1 };
}
async function list(userId, query = {}) {
  const scope = await actor(userId);
  const flowWhere = query.flow === "externalRepair"
    ? (query.view === "history" ? externalRepairHistoryWhere(scope, userId) : externalRepairListWhere(scope))
    : query.flow === "warrantyReplacement" && query.view === "history"
      ? warrantyReplacementHistoryWhere(scope, userId)
      : null;
  const include = query.view === "history" ? historyDetail : undefined;
  const rows = await prisma.afterSalesCase.findMany({
    where: {
      AND: [
        afterSalesVisibility(scope),
        ...(scope.branches ? [{ branchId: { in: scope.branches } }] : []),
        ...(flowWhere ? [flowWhere] : []),
        ...(query.status ? [{ status: query.status }] : []),
        ...(query.type ? [{ type: query.type }] : []),
      ],
    },
    ...(include ? { include } : {}),
    orderBy: { requestedAt: "desc" },
    take: Number(query.limit) || 100,
  });
  return attachProducts(rows);
}
async function get(userId, id) { const scope = await actor(userId); const row = await prisma.afterSalesCase.findFirst({ where: { id: Number(id), ...afterSalesVisibility(scope), ...(scope.branches ? { branchId: { in: scope.branches } } : {}) }, include: detail }); if (!row) throw { status: 404, code: "AFTER_SALES_NOT_FOUND", message: "After-sales case not found" }; return attachProducts(row); }

async function listSelf(userId, query = {}) { const rows = await prisma.afterSalesCase.findMany({ where: { customerId: Number(userId), ...(query.status ? { status: query.status } : {}), ...(query.type ? { type: query.type } : {}) }, include: detail, orderBy: { requestedAt: "desc" }, take: Number(query.limit) || 100 }); return attachProducts(rows); }
async function listWarrantyItems(userId) {
  const paidStatuses = ["SUCCEEDED", "PARTIALLY_REFUNDED"];
  const [onlineOrders, posOrders, cases] = await Promise.all([
    prisma.order.findMany({ where: { customerId: Number(userId), status: "DELIVERED", payments: { some: { status: { in: paidStatuses } } } }, select: { id: true, code: true, deliveredAt: true, createdAt: true, items: { select: { id: true, quantity: true, productId: true, warrantyMonthsAtPurchase: true, product: { select: { name: true, sku: true, thumbnail: true, warrantyMonths: true } }, serials: { select: { serialNumber: true } } } } }, orderBy: { deliveredAt: "desc" } }),
    prisma.posOrder.findMany({ where: { customerId: Number(userId), status: "COMPLETED", payments: { some: { status: { in: paidStatuses } } } }, select: { id: true, createdAt: true, items: { select: { id: true, quantity: true, productId: true, warrantyMonthsAtPurchase: true, product: { select: { name: true, sku: true, thumbnail: true, warrantyMonths: true } }, serials: { select: { serialNumber: true } } } } }, orderBy: { createdAt: "desc" } }),
    prisma.afterSalesCase.findMany({ where: { customerId: Number(userId) }, select: { id: true, code: true, type: true, status: true, orderItemId: true, posOrderItemId: true, serialNumber: true, componentType: true, requestedAt: true }, orderBy: { requestedAt: "desc" } }),
  ]);
  const rows = [];
  function append(sourceType, order, item, purchaseAt) {
    const itemCases = cases.filter((entry) => sourceType === "ONLINE" ? entry.orderItemId === item.id : entry.posOrderItemId === item.id);
    const deviceUnits = listDeviceUnits(sourceType, item);
    const knownDeviceCodes = new Set(deviceUnits.map((unit) => unit.deviceCode));
    const legacyCases = itemCases.filter((entry) => !knownDeviceCodes.has(entry.serialNumber));
    for (const unit of deviceUnits) {
      const deviceCode = unit.deviceCode;
      rows.push({
        id: `${sourceType}-${item.id}-${deviceCode}`,
        sourceType,
        orderId: order.id,
        orderCode: sourceType === "ONLINE" ? order.code : `POS-${order.id}`,
        orderItemId: sourceType === "ONLINE" ? item.id : null,
        posOrderItemId: sourceType === "POS" ? item.id : null,
        productId: item.productId,
        product: item.product,
        deviceCode,
        serialNumber: deviceCode,
        hasRecordedSerial: item.serials?.some((serial) => serial.serialNumber === deviceCode) || false,
        purchaseAt,
        coverage: buildWarrantyCoverage(purchaseAt, item.warrantyMonthsAtPurchase ?? item.product.warrantyMonths ?? 24),
        cases: [
          ...itemCases.filter((entry) => entry.serialNumber === deviceCode),
          ...(unit.unitIndex === 1 ? legacyCases : []),
        ],
      });
    }
  }
  for (const order of onlineOrders) for (const item of order.items) append("ONLINE", order, item, order.deliveredAt || order.createdAt);
  for (const order of posOrders) for (const item of order.items) append("POS", order, item, order.createdAt);
  return rows.sort((left, right) => new Date(right.purchaseAt) - new Date(left.purchaseAt));
}
async function getSelf(userId, id) { const row = await prisma.afterSalesCase.findFirst({ where: { id: Number(id), customerId: Number(userId) }, include: detail }); if (!row) throw { status: 404, code: "AFTER_SALES_NOT_FOUND", message: "After-sales case not found" }; return attachProducts(row); }

export {
  actor,
  attachProducts,
  detail,
  get,
  getSelf,
  list,
  listSelf,
  listWarrantyItems,
};

