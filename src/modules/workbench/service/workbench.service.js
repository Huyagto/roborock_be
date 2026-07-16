import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { assertInventoryTransition } from "@/modules/inventory-workflows/domain/inventory-workflows.policy.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { assertFaultyProductTransition } from "@/modules/tech/domain/tech-workflow.policy.js";
import bcrypt from "bcryptjs";
import env from "@/config/env.js";
import { createShippingOrder } from "@/shared/services/shipping.service.js";

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

function branchScopePayload(branchIds) {
  return branchIds === null ? { scope: "global", branchIds: [] } : { scope: "branch", branchIds };
}

async function getScope(userId) {
  const userScope = await repo.findUserScope(userId);
  if (!userScope) throw { status: 404, message: "User not found", code: "RESOURCE_NOT_FOUND" };

  return {
    user: userScope,
    branchIds: repo.deriveBranchIds(userScope),
  };
}

function getRoleName(scope) {
  return scope.user?.role?.name;
}

function getOnlineOrderBranchIds(scope) {
  return getRoleName(scope) === ROLES.CUSTOMER_SERVICE_STAFF ? null : scope.branchIds;
}

function getCustomerTicketBranchIds(scope) {
  return getRoleName(scope) === ROLES.CUSTOMER_SERVICE_STAFF ? null : scope.branchIds;
}

function assertRole(roleName, allowedRoles, message = "Role is not allowed for this workflow step") {
  if (!allowedRoles.includes(roleName)) {
    throw { status: 403, message, code: "PERMISSION_DENIED" };
  }
}

function assertStatusTransition(currentStatus, nextStatus, allowedTransitions, message = "Invalid workflow status transition") {
  const allowedNextStatuses = allowedTransitions[currentStatus] || [];
  if (!allowedNextStatuses.includes(nextStatus)) {
    throw { status: 400, message, code: "INVALID_WORKFLOW_TRANSITION" };
  }
}

function normalizeTicketTypeValue(type, subject) {
  const normalizedSubject = String(subject || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim()
    .toLowerCase();
  if (type === "ORDER_SUPPORT" && /^doi tra\b/.test(normalizedSubject)) {
    return "RETURN";
  }
  return type;
}

function normalizeTicket(ticket) {
  if (!ticket) return ticket;
  return {
    ...ticket,
    type: normalizeTicketTypeValue(ticket.type, ticket.subject),
  };
}

function filterTicketsForRole(roleName, tickets) {
  if (roleName === ROLES.CUSTOMER_SERVICE_STAFF) {
    return tickets.filter((ticket) => ticket.type === "COMPLAINT");
  }
  if (roleName === ROLES.TECHNICAL_STAFF) {
    return tickets.filter((ticket) => ["RETURN", "WARRANTY"].includes(ticket.type));
  }
  return tickets;
}

function normalizePosOrderPayload(order) {
  return {
    ...order,
    totalAmount: toNumber(order.totalAmount),
    pricing: order.pricing
      ? {
          ...order.pricing,
          subtotal: toNumber(order.pricing.subtotal),
          discountValue: toNumber(order.pricing.discountValue),
          discountAmount: toNumber(order.pricing.discountAmount),
          totalAmount: toNumber(order.pricing.totalAmount),
        }
      : undefined,
    items: order.items.map((row) => ({
      ...row,
      price: toNumber(row.price),
    })),
    payments: (order.payments || []).map((payment) => ({
      ...payment,
      amount: toNumber(payment.amount),
    })),
  };
}

function buildInvoiceText(invoice) {
  const lines = [
    "ROBOROCK POS INVOICE",
    `Invoice: POS-${invoice.id}`,
    `Date: ${new Date(invoice.createdAt).toLocaleString("vi-VN")}`,
    `Branch: ${invoice.branch?.name || "-"}`,
    `Cashier: ${invoice.staff?.fullName || "-"}`,
    `Staff: ${invoice.staff?.fullName || "-"}`,
    "",
    "Items:",
    ...invoice.items.map((item) => `- ${item.product?.name || "-"} x${item.quantity} @ ${item.price} = ${item.lineTotal}`),
    "",
    `Subtotal: ${invoice.pricing?.subtotal ?? invoice.totalAmount}`,
    `Discount: ${invoice.pricing?.discountAmount || 0}${invoice.pricing?.discountCode ? ` (${invoice.pricing.discountCode})` : ""}`,
    `Total: ${invoice.totalAmount}`,
    `Status: ${invoice.status}`,
    `Payment: ${(invoice.payments || []).map((payment) => `${payment.method}:${payment.amount}`).join(", ") || invoice.paymentMethod}`,
    invoice.note ? `Note: ${invoice.note}` : "",
  ].filter(Boolean);

  return lines.join("\n");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;");
}

function buildInvoiceHtml(invoice) {
  const rows = invoice.items.map((item) => `
    <tr>
      <td>${escapeHtml(item.product?.name || "-")}</td>
      <td>${escapeHtml(item.product?.sku || "-")}</td>
      <td>${item.quantity}</td>
      <td>${item.price}</td>
      <td>${item.lineTotal}</td>
    </tr>`).join("");

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <title>POS-${invoice.id}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 24px; color: #111; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    td, th { border: 1px solid #ccc; padding: 8px; text-align: left; }
    .totals { margin-top: 16px; }
  </style>
</head>
<body>
  <h1>Roborock POS Invoice</h1>
  <p>Invoice: POS-${invoice.id}</p>
  <p>Date: ${escapeHtml(new Date(invoice.createdAt).toLocaleString("vi-VN"))}</p>
  <p>Branch: ${escapeHtml(invoice.branch?.name || "-")}</p>
  <p>Cashier: ${escapeHtml(invoice.staff?.fullName || "-")}</p>
  <table>
    <thead>
      <tr><th>Product</th><th>SKU</th><th>Qty</th><th>Price</th><th>Total</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <p>Subtotal: ${invoice.pricing?.subtotal ?? invoice.totalAmount}</p>
    <p>Discount: ${invoice.pricing?.discountAmount || 0}${invoice.pricing?.discountCode ? ` (${escapeHtml(invoice.pricing.discountCode)})` : ""}</p>
    <p>Total: ${invoice.totalAmount}</p>
    <p>Status: ${escapeHtml(invoice.status)}</p>
    ${invoice.note ? `<p>Note: ${escapeHtml(invoice.note)}</p>` : ""}
  </div>
</body>
</html>`;
}

function escapePdfText(value) {
  return String(value ?? "").replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function buildSimplePdf(lines) {
  const streamLines = [
    "BT",
    "/F1 12 Tf",
    "50 800 Td",
    ...lines.flatMap((line, index) => index === 0 ? [`(${escapePdfText(line)}) Tj`] : ["0 -16 Td", `(${escapePdfText(line)}) Tj`]),
    "ET",
  ];
  const content = streamLines.join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >> endobj",
    `4 0 obj << /Length ${Buffer.byteLength(content, "utf8")} >> stream\n${content}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${object}\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let index = 1; index < offsets.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

async function getOverview(userId) {
  const { branchIds } = await getScope(userId);
  const summary = await repo.getOverview({ branchIds });

  return {
    ...summary,
    ...branchScopePayload(branchIds),
  };
}

async function listBranches(userId) {
  const { branchIds } = await getScope(userId);
  return repo.listBranchesByScope({ branchIds });
}

async function listWarehouses(userId) {
  const { branchIds } = await getScope(userId);
  return repo.listWarehousesByScope({ branchIds });
}

async function listInventory(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listInventory({
    branchIds,
    warehouseId: query.warehouseId,
    search: query.search,
  });
  return items.map((item) => ({
    ...item,
    product: {
      ...item.product,
      pricePos: toNumber(item.product.pricePos),
      priceOnline: toNumber(item.product.priceOnline),
    },
  }));
}

async function listInventoryHistory(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listInventoryTransactions({
    branchIds,
    warehouseId: query.warehouseId,
    search: query.search,
    type: query.type,
  });
}

async function listLowStockAlerts(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listLowStockAlerts({
    branchIds,
    warehouseId: query.warehouseId,
    threshold: query.threshold,
  });
}

async function listTransfers(userId, query = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const rows = await repo.listTransfers({
    branchIds,
    status: query.status,
  });
  if (getRoleName(scope) !== ROLES.WAREHOUSE_STAFF || branchIds === null) return rows;
  return rows.filter((row) => {
    const status = String(row.status || "");
    if (["WAITING_SOURCE_WAREHOUSE", "APPROVED", "SOURCE_WAREHOUSE_PICKING", "PARTIALLY_DISPATCHED", "DISPATCHED"].includes(status)) {
      return branchIds.includes(Number(row.fromWarehouse?.branch?.id));
    }
    if (status === "IN_TRANSIT") return false;
    if (["DESTINATION_RECEIVING", "PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED"].includes(status)) {
      return Number(row.receiver?.id) === Number(userId)
        && branchIds.includes(Number(row.toWarehouse?.branch?.id));
    }
    return branchIds.includes(Number(row.fromWarehouse?.branch?.id)) || branchIds.includes(Number(row.toWarehouse?.branch?.id));
  });
}

async function listTransferReceiverOptions(userId, id) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.STORE_SUPERVISOR], "Only the receiving branch supervisor can assign a receiver");
  const transfer = (await repo.listTransfers({ branchIds: scope.branchIds })).find((row) => Number(row.id) === Number(id));
  if (!transfer) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Transfer not found" };
  const receivingBranchId = Number(transfer.toWarehouse?.branch?.id);
  if (scope.branchIds !== null && !scope.branchIds.includes(receivingBranchId)) {
    throw { status: 403, code: "PERMISSION_DENIED", message: "Supervisor can only assign receipts for their own branch" };
  }
  if (!["IN_TRANSIT", "DESTINATION_RECEIVING"].includes(transfer.status)) {
    throw { status: 409, code: "INVALID_WORKFLOW_STATE", message: "Transfer is not waiting for receiver assignment" };
  }
  return repo.listEligibleTransferReceivers(receivingBranchId);
}

async function assignTransferReceiver(userId, id, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.STORE_SUPERVISOR], "Only the receiving branch supervisor can assign a receiver");
  const transfer = (await repo.listTransfers({ branchIds: scope.branchIds })).find((row) => Number(row.id) === Number(id));
  if (!transfer) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Transfer not found" };
  const receivingBranchId = Number(transfer.toWarehouse?.branch?.id);
  if (scope.branchIds !== null && !scope.branchIds.includes(receivingBranchId)) {
    throw { status: 403, code: "PERMISSION_DENIED", message: "Supervisor can only assign receipts for their own branch" };
  }
  return repo.assignTransferReceiver({
    transferId: id,
    warehouseStaffId: payload.warehouseStaffId,
    supervisorId: userId,
  });
}

async function getTransferDetail(userId, id) {
  const rows = await listTransfers(userId);
  const transfer = rows.find((row) => Number(row.id) === Number(id));
  if (!transfer) throw { status: 404, message: "Transfer not found", code: "RESOURCE_NOT_FOUND" };
  return transfer;
}

async function createTransferRequest(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF, ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only warehouse, supervisor or ops can create transfer requests");
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));
  const allWarehouses = await repo.listWarehousesByScope({ branchIds: null });
  const allWarehouseIds = new Set(allWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.fromWarehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  if (!allWarehouseIds.has(Number(payload.toWarehouseId))) {
    throw { status: 404, message: "Destination warehouse not found", code: "RESOURCE_NOT_FOUND" };
  }

  if (Number(payload.fromWarehouseId) === Number(payload.toWarehouseId)) {
    throw { status: 400, message: "Source and destination warehouse must be different", code: "VALIDATION_ERROR" };
  }

  const created = await repo.createTransferRequest({
    requestedBy: userId,
    fromWarehouseId: payload.fromWarehouseId,
    toWarehouseId: payload.toWarehouseId,
    note: payload.note,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "transfer.create",
    description: `Created transfer request #${created.id}`,
    newValue: { id: created.id, status: created.status },
  });

  return created;
}

async function updateTransferStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const transfers = await repo.listTransfers({ branchIds, status: undefined });
  const existed = transfers.find((item) => Number(item.id) === Number(id));

  if (!existed) {
    throw { status: 404, message: "Transfer not found", code: "RESOURCE_NOT_FOUND" };
  }
  assertInventoryTransition("transfer", existed.status, payload.status);

  if (["APPROVED", "WAITING_SOURCE_WAREHOUSE"].includes(payload.status)) {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR], "Only store supervisor can approve branch transfer requests");
    assertStatusTransition(existed.status, payload.status, {
      PENDING: ["APPROVED", "REJECTED", "CANCELLED"],
      WAITING_SOURCE_SUPERVISOR: ["WAITING_SOURCE_WAREHOUSE", "REJECTED", "CANCELLED"],
    });
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) {
      throw { status: 403, message: "Supervisor can only approve requests from their managed branch", code: "PERMISSION_DENIED" };
    }
  } else if (payload.status === "SOURCE_WAREHOUSE_PICKING") {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only source warehouse can start picking");
    assertStatusTransition(existed.status, payload.status, { APPROVED: ["SOURCE_WAREHOUSE_PICKING"] });
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) throw { status: 403, message: "Only source branch warehouse can pick", code: "PERMISSION_DENIED" };
  } else if (["PARTIALLY_DISPATCHED", "DISPATCHED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only source warehouse can dispatch transfer");
    assertStatusTransition(existed.status, payload.status, { SOURCE_WAREHOUSE_PICKING: ["PARTIALLY_DISPATCHED", "DISPATCHED"], PARTIALLY_DISPATCHED: ["PARTIALLY_DISPATCHED", "DISPATCHED"], DISPATCHED: ["DISPATCHED"] });
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) throw { status: 403, message: "Only source branch warehouse can dispatch", code: "PERMISSION_DENIED" };
  } else if (payload.status === "IN_TRANSIT" && existed.status === "WAITING_SOURCE_WAREHOUSE") {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only source warehouse can confirm transfer outbound");
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) throw { status: 403, message: "Only source branch warehouse can confirm outbound", code: "PERMISSION_DENIED" };
  } else if (payload.status === "IN_TRANSIT") {
    assertRole(roleName, [ROLES.OPERATIONS_MANAGER], "Only operations can mark a dispatched transfer in transit");
    assertStatusTransition(existed.status, payload.status, { DISPATCHED: ["IN_TRANSIT"] });
  } else if (["PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "COMPLETED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only destination warehouse can receive transfer");
    assertStatusTransition(existed.status, payload.status, { DESTINATION_RECEIVING: ["PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "COMPLETED"], PARTIALLY_RECEIVED: ["PARTIALLY_RECEIVED", "COMPLETED", "DISCREPANCY_REPORTED"], COMPLETED: ["COMPLETED"] });
    if (branchIds !== null && !branchIds.includes(Number(existed.toWarehouse.branch.id))) throw { status: 403, message: "Only destination branch warehouse can receive", code: "PERMISSION_DENIED" };
    if (Number(existed.receiver?.id) !== Number(userId)) throw { status: 403, message: "Only the assigned warehouse staff can receive this transfer", code: "TRANSFER_RECEIVER_MISMATCH" };
  } else if (payload.status === "REJECTED" || payload.status === "CANCELLED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only supervisor or ops can reject/cancel transfer requests");
    assertStatusTransition(existed.status, payload.status, { PENDING: ["REJECTED", "CANCELLED"], WAITING_SOURCE_SUPERVISOR: ["REJECTED", "CANCELLED"], APPROVED: ["CANCELLED"], WAITING_SOURCE_WAREHOUSE: ["CANCELLED"], SOURCE_WAREHOUSE_PICKING: ["CANCELLED"] });
    if (roleName === ROLES.STORE_SUPERVISOR && branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) throw { status: 403, message: "Supervisor can only cancel source-branch transfers", code: "PERMISSION_DENIED" };
  }

  const updated = await repo.updateTransferRequestStatus(id, {
    status: payload.status,
    actorId: userId,
    items: payload.items,
    note: payload.status === "DISCREPANCY_REPORTED" && payload.issueType
      ? `[${payload.issueType}] ${payload.note}`
      : payload.note,
    idempotencyKey: payload.idempotencyKey,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "transfer.status.update",
    description: `Updated transfer #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return updated;
}

async function resolveTransferDiscrepancy(userId, transferId, discrepancyId, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.OPERATIONS_MANAGER], "Only operations can resolve transfer discrepancies");
  const transfer = (await repo.listTransfers({ branchIds: scope.branchIds, status: undefined })).find((item) => Number(item.id) === Number(transferId));
  if (!transfer) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Transfer not found" };
  const result = await repo.resolveTransferDiscrepancy({ transferId, discrepancyId, resolvedBy: userId, ...payload });
  await recordAudit({ userId, module: "workbench", action: "transfer.discrepancy.resolve", description: `Resolved discrepancy #${discrepancyId} of transfer #${transferId}`, newValue: payload });
  return result;
}

async function listInventoryAllocations(userId, query = {}) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF, ROLES.OPERATIONS_MANAGER], "Only warehouse or operations can view allocations");
  return repo.listInventoryAllocations({ branchIds: scope.branchIds, status: query.status || "PROPOSED" });
}

async function actOnInventoryAllocation(userId, id, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF], "Only warehouse can confirm or cancel allocations");
  const result = await repo.actOnInventoryAllocation({ id, actorId: userId, branchIds: scope.branchIds, ...payload });
  await recordAudit({ userId, module: "workbench", action: `allocation.${payload.action.toLowerCase()}`, description: `${payload.action} allocation #${id}`, newValue: payload });
  return result;
}

function mapImportReceipt(item) {
  return {
    ...item,
    items: item.items.map((row) => ({
      ...row,
      importPrice: toNumber(row.importPrice),
    })),
  };
}

async function listImportReceipts(userId) {
  const { branchIds } = await getScope(userId);
  const [items, suppliers] = await Promise.all([
    repo.listImportReceipts({ branchIds }),
    repo.listSuppliers(),
  ]);

  return {
    items: items.map(mapImportReceipt),
    suppliers,
  };
}

async function listStocktakings(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listStocktakings({
    branchIds,
    status: query.status,
  });
}

async function createStocktaking(userId, payload) {
  const { branchIds } = await getScope(userId);
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  return repo.createStocktaking({
    warehouseId: payload.warehouseId,
    createdBy: userId,
    note: payload.note,
    items: payload.items,
  });
}

async function updateStocktakingStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const stocktakings = await repo.listStocktakings({ branchIds, status: undefined });
  const existed = stocktakings.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Stocktaking not found", code: "RESOURCE_NOT_FOUND" };
  assertInventoryTransition("stocktaking", existed.status, payload.status);

  if (["COUNTING", "SUBMITTED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only warehouse staff can count and submit stocktaking reports");
  } else if (["STORE_REVIEWING", "CONFIRMED", "RECOUNT_REQUIRED", "REJECTED", "POSTED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only supervisor or operations can review and post stocktaking");
  }

  const updated = await repo.updateStocktakingStatus(id, {
    status: payload.status,
    actorId: userId,
    note: payload.note,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "stocktaking.status.update",
    description: `Updated stocktaking #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return updated;
}

async function listFaultyProducts(userId, query = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  return repo.listFaultyProducts({
    branchIds,
    status: query.status,
    warehouseReplacementOnly: getRoleName(scope) === ROLES.WAREHOUSE_STAFF,
  });
}

async function updateFaultyProductStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const items = await repo.listFaultyProducts({ branchIds, status: undefined });
  const existed = items.find((item) => Number(item.id) === Number(id));

  if (!existed) {
    throw { status: 404, message: "Faulty product not found", code: "RESOURCE_NOT_FOUND" };
  }

  const isWarehouseReceipt = roleName === ROLES.WAREHOUSE_STAFF && existed.status === "PENDING" && payload.status === "WARRANTY";
  if (isWarehouseReceipt && existed.afterSalesCaseId) {
    throw { status: 409, code: "USE_WARRANTY_REPLACEMENT_ENDPOINT", message: "Complete an approved warranty replacement with its replacement serial instead of updating the faulty-product status" };
  }
  if (["REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"].includes(payload.status) && !isWarehouseReceipt) {
    assertRole(roleName, [ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR, ROLES.BOD], "Only tech, supervisor or BOD can update faulty product workflow");
  }

  if (payload.status === "WARRANTY" && !isWarehouseReceipt) {
    assertRole(roleName, [ROLES.TECHNICAL_STAFF, ROLES.BOD], "Only technical staff or BOD can classify supplier warranty fault");
  }

  assertFaultyProductTransition({
    roleName,
    fromStatus: existed.status,
    toStatus: payload.status,
  });

  const updated = await repo.updateFaultyProductStatus(id, {
    status: payload.status,
    resolvedBy: userId,
    receivedByWarehouse: isWarehouseReceipt,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "faulty-product.status.update",
    description: `Updated faulty product #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return updated;
}

async function createFaultyProduct(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.POS_STAFF, ROLES.WAREHOUSE_STAFF, ROLES.TECHNICAL_STAFF], "Only service, POS, warehouse or tech can report faulty products");
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  const created = await repo.createFaultyProduct({
    warehouseId: payload.warehouseId,
    productId: payload.productId,
    reportedBy: userId,
    quantity: payload.quantity,
    reason: payload.reason,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "faulty-product.create",
    description: `Reported faulty product #${created.id}`,
    newValue: { id: created.id, status: created.status, productId: payload.productId },
  });

  return created;
}

async function listPosOrders(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listPosOrders({
    branchIds,
    status: query.status,
  });

  return items.map(normalizePosOrderPayload);
}

async function createPosSale(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.POS_STAFF], "Only POS staff can create POS sales");
  if (branchIds !== null && !branchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Branch is outside your scope", code: "PERMISSION_DENIED" };
  }
  const scopedBranchId = branchIds?.length === 1 ? branchIds[0] : Number(payload.branchId);

  const created = await repo.createPosSale({
    branchId: scopedBranchId,
    staffId: userId,
    customerId: payload.customerId,
    paymentMethod: payload.paymentMethod,
    note: payload.note,
    markAsPaid: payload.markAsPaid !== false,
    discountCode: payload.discountCode,
    discountType: payload.discountType,
    discountValue: payload.discountValue,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "pos.sale.create",
    description: `Created POS order #${created.id}`,
    newValue: { id: created.id, status: created.status, totalAmount: toNumber(created.totalAmount) },
  });

  return normalizePosOrderPayload(created);
}

async function updatePosOrderStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.POS_STAFF, ROLES.STORE_SUPERVISOR], "Only POS staff or supervisor can update POS order status");
  const existed = await repo.getPosOrder({ branchIds, id });

  if (!existed) throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };

  if (payload.status === existed.status) {
    return normalizePosOrderPayload(existed);
  }

  if (payload.status === "COMPLETED") {
    throw { status: 400, message: "POS completion must be confirmed by warehouse pick flow", code: "INVALID_WORKFLOW_TRANSITION" };
  }

  assertStatusTransition(existed.status, payload.status, {
    DRAFT: ["PENDING_PAYMENT", "CANCELLED"],
    PENDING_PAYMENT: ["PAID", "CANCELLED"],
    PAID: ["CANCELLED"],
  });

  if (payload.status === "CANCELLED") {
    return cancelPosOrder(userId, id, {});
  }

  const updated = await repo.updatePosOrderStatus(id, { status: payload.status });
  await recordAudit({
    userId,
    module: "workbench",
    action: "pos-order.status.update",
    description: `Updated POS order #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return normalizePosOrderPayload(updated);
}

async function cancelPosOrder(userId, id, payload = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.POS_STAFF, ROLES.STORE_SUPERVISOR], "Only POS staff or supervisor can cancel POS orders");
  const existed = await repo.getPosOrder({ branchIds, id });

  if (!existed) throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };
  if (existed.status === "CANCELLED") return normalizePosOrderPayload(existed);
  if (!["DRAFT", "PENDING_PAYMENT", "PAID"].includes(existed.status)) {
    throw { status: 400, message: "Completed POS orders cannot be cancelled", code: "INVALID_WORKFLOW_TRANSITION" };
  }

  const updated = await repo.cancelPosOrder(id, {
    reason: payload.reason,
    actorId: userId,
    branchIds,
  });

  return normalizePosOrderPayload(updated);
}

async function listWarehousePickRequests(userId) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listWarehousePickRequests({ branchIds });
  return items.map((item) => ({
    ...item,
    totalAmount: toNumber(item.totalAmount),
    items: item.items.map((row) => ({ ...row, price: toNumber(row.price) })),
  }));
}

async function completeWarehousePickRequest(userId, type, id) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF], "Only warehouse staff can complete pick requests");
  if (type === "pos") {
    const updated = await repo.completePosPickRequest(id, { actorId: userId, branchIds });
    if (!updated) throw { status: 404, message: "Warehouse pick request not found", code: "RESOURCE_NOT_FOUND" };
    return {
      type: "pos",
      ...updated,
      totalAmount: toNumber(updated.totalAmount),
      items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    };
  }

  if (type === "online") {
    const requests = await repo.listWarehousePickRequests({ branchIds });
    const existed = requests.find((item) => item.type === type && Number(item.id) === Number(id));
    if (!existed) throw { status: 404, message: "Warehouse pick request not found", code: "RESOURCE_NOT_FOUND" };
    const updated = await repo.completeOnlinePickRequest(id, { actorId: userId });
    return {
      type: "online",
      ...updated,
      totalAmount: toNumber(updated.totalAmount),
      shippingFee: toNumber(updated.shippingFee),
      items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
      payments: updated.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
    };
  }

  throw { status: 400, message: "Invalid pick request type", code: "VALIDATION_ERROR" };
}

async function listOnlineOrders(userId, query = {}) {
  const scope = await getScope(userId);
  const branchIds = getOnlineOrderBranchIds(scope);
  const items = await repo.listOnlineOrders({ branchIds, status: query.status });

  return items.map((item) => ({
    ...item,
    totalAmount: toNumber(item.totalAmount),
    shippingFee: toNumber(item.shippingFee),
    items: item.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    payments: item.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  }));
}

async function updateOnlineOrderDetails(userId, id, payload) {
  const scope = await getScope(userId);
  const branchIds = getOnlineOrderBranchIds(scope);
  assertRole(getRoleName(scope), [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR], "Only service staff or supervisor can update online order details");
  const orders = await repo.listOnlineOrders({ branchIds, status: undefined });
  const existed = orders.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Order not found", code: "RESOURCE_NOT_FOUND" };

  if (payload.branchId && branchIds !== null && !branchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Destination branch is outside your scope", code: "PERMISSION_DENIED" };
  }

  const updated = await repo.updateOnlineOrderDetails(id, payload);
  await recordAudit({
    userId,
    module: "workbench",
    action: "online-order.detail.update",
    description: `Updated online order #${id} details`,
    oldValue: {
      branchId: existed.branch?.id || null,
      shippingAddress: existed.shippingAddress,
      trackingNumber: existed.trackingNumber || null,
      note: existed.note || null,
    },
    newValue: {
      branchId: updated?.branch?.id || null,
      shippingAddress: updated?.shippingAddress || null,
      trackingNumber: updated?.trackingNumber || null,
      note: updated?.note || null,
    },
  });

  return {
    ...updated,
    totalAmount: toNumber(updated.totalAmount),
    shippingFee: toNumber(updated.shippingFee),
    items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    payments: updated.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  };
}

async function updateOnlineOrderStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const branchIds = getOnlineOrderBranchIds(scope);
  const roleName = getRoleName(scope);
  const orders = await repo.listOnlineOrders({ branchIds, status: undefined });
  const existed = orders.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Order not found", code: "RESOURCE_NOT_FOUND" };

  if (["CONFIRMED", "PREPARING", "SHIPPING", "DELIVERED", "CANCELLED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR], "Only service staff or supervisor can update online order service status");
  }

  if (payload.status === "READY_TO_SHIP") {
    throw { status: 400, message: "READY_TO_SHIP must be confirmed by warehouse pick flow", code: "INVALID_WORKFLOW_TRANSITION" };
  }

  assertStatusTransition(existed.status, payload.status, {
    PENDING_CONFIRMATION: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["PREPARING", "CANCELLED"],
    PREPARING: ["CANCELLED"],
    READY_TO_SHIP: ["SHIPPING", "CANCELLED"],
    SHIPPING: ["DELIVERED"],
  });

  const shipping = payload.status === "SHIPPING"
    ? await createShippingOrder({ order: existed })
    : undefined;
  const updated = await repo.updateOnlineOrderStatus(id, { status: payload.status, actorId: userId, shipping });
  await recordAudit({
    userId,
    module: "workbench",
    action: "online-order.status.update",
    description: `Updated online order #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return {
    ...updated,
    totalAmount: toNumber(updated.totalAmount),
    shippingFee: toNumber(updated.shippingFee),
    items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    payments: updated.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  };
}

async function listCustomers(userId, query = {}) {
  await getScope(userId);
  const customers = await repo.listCustomers(query);
  return customers.map((customer) => ({
    ...customer,
    phone: customer.profiles?.[0]?.phone || null,
    address: customer.profiles?.[0]?.address || null,
    orders: customer.orders.map((order) => ({ ...order, totalAmount: toNumber(order.totalAmount) })),
  }));
}

async function createCustomer(userId, payload) {
  await getScope(userId);
  const password = await bcrypt.hash(`customer-${Date.now()}`, Number(env.BCRYPT_SALT_ROUNDS));
  const created = await repo.createCustomer({
    fullName: payload.fullName,
    email: payload.email,
    phone: payload.phone,
    address: payload.address,
    status: payload.status,
    password,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "customer.create",
    description: `Created customer ${created.email}`,
    newValue: { id: created.id, email: created.email, fullName: created.fullName },
  });

  return {
    ...created,
    phone: created.profiles?.[0]?.phone || null,
    address: created.profiles?.[0]?.address || null,
  };
}

async function updateCustomer(userId, id, payload) {
  await getScope(userId);
  const current = await repo.getCustomerById(id);
  if (!current) {
    throw { status: 404, message: "Customer not found", code: "RESOURCE_NOT_FOUND" };
  }

  const updated = await repo.updateCustomer(id, payload);
  await recordAudit({
    userId,
    module: "workbench",
    action: "customer.update",
    description: `Updated customer ${updated.email}`,
    oldValue: current,
    newValue: updated,
  });

  return {
    ...updated,
    phone: updated.profiles?.[0]?.phone || null,
    address: updated.profiles?.[0]?.address || null,
  };
}

async function getCustomerCareHistory(userId, customerId) {
  await getScope(userId);
  const history = await repo.getCustomerCareHistory(customerId);
  if (!history) {
    throw { status: 404, message: "Customer not found", code: "RESOURCE_NOT_FOUND" };
  }
  return {
    ...history,
    phone: history.profiles?.[0]?.phone || null,
    address: history.profiles?.[0]?.address || null,
    posOrders: (history.posOrders || []).map((order) => ({
      ...order,
      totalAmount: toNumber(order.totalAmount),
      items: (order.items || []).map((item) => ({ ...item, price: toNumber(item.price) })),
    })),
    orders: (history.orders || []).map((order) => ({ ...order, totalAmount: toNumber(order.totalAmount) })),
  };
}

async function listCustomerTickets(userId, query = {}) {
  const scope = await getScope(userId);
  const branchIds = getCustomerTicketBranchIds(scope);
  const roleName = getRoleName(scope);
  const items = await repo.listCustomerTickets({
    branchIds,
    status: query.status,
    type: query.type === "RETURN" ? "ORDER_SUPPORT" : query.type,
    includeUnassigned: [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR].includes(roleName),
  });
  return filterTicketsForRole(roleName, items.map(normalizeTicket));
}

async function createCustomerTicket(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const ticketBranchIds = payload.orderId && !payload.posOrderId ? getOnlineOrderBranchIds(scope) : branchIds;
  assertRole(
    getRoleName(scope),
    [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.POS_STAFF, ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR],
    "Only branch staff can create customer tickets from workbench",
  );

  if (payload.branchId && ticketBranchIds !== null && !ticketBranchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Branch is outside your scope", code: "PERMISSION_DENIED" };
  }

  if (payload.orderId && !payload.posOrderId) {
    const orders = await repo.listOnlineOrders({ branchIds: ticketBranchIds, status: undefined });
    const onlineOrder = orders.find((order) => Number(order.id) === Number(payload.orderId));
    if (!onlineOrder) {
      throw { status: 404, message: "Khong tim thay don online", code: "RESOURCE_NOT_FOUND" };
    }
    if (onlineOrder.status !== "DELIVERED") {
      throw { status: 400, message: "Chi tao doi tra hoac bao hanh cho don online da giao hoan tat", code: "VALIDATION_ERROR" };
    }
    if (payload.customerId && Number(onlineOrder.customerId) !== Number(payload.customerId)) {
      throw { status: 400, message: "Don online khong thuoc khach hang da chon", code: "VALIDATION_ERROR" };
    }
    if (payload.orderItemId || payload.productId) {
      const orderItem = onlineOrder.items.find((item) => Number(item.id) === Number(payload.orderItemId));
      if (!orderItem || Number(orderItem.productId) !== Number(payload.productId)) {
        throw { status: 400, message: "San pham khong thuoc don online da chon", code: "VALIDATION_ERROR" };
      }
    }
  }

  let posTicketContext = null;
  if (payload.posOrderId) {
    const posOrder = await repo.getPosOrderForCustomerTicket(payload.posOrderId, payload.customerId);
    if (!posOrder) {
      throw { status: 404, message: "Khong tim thay don POS cua khach hang nay", code: "RESOURCE_NOT_FOUND" };
    }
    if (posOrder.status === "CANCELLED") {
      throw { status: 400, message: "Khong the tao yeu cau tu don POS da huy", code: "VALIDATION_ERROR" };
    }
    if (branchIds !== null && !branchIds.includes(Number(posOrder.branchId))) {
      throw { status: 403, message: "POS order branch is outside your scope", code: "PERMISSION_DENIED" };
    }

    const orderItem = posOrder.items.find((item) => Number(item.id) === Number(payload.orderItemId));
    if (!orderItem || Number(orderItem.productId) !== Number(payload.productId)) {
      throw { status: 400, message: "San pham khong thuoc don POS da chon", code: "VALIDATION_ERROR" };
    }
    posTicketContext = { posOrder, orderItem };
  }

  const requestedType = payload.type === "RETURN" ? "ORDER_SUPPORT" : payload.type;
  const subject = payload.subject?.trim()
    || (payload.type === "RETURN"
      ? "Đổi trả đơn hàng"
      : payload.type === "WARRANTY"
        ? "Yêu cầu bảo hành"
        : "Yêu cầu hỗ trợ khách hàng");
  const message = payload.message?.trim()
    || [payload.reason?.trim(), payload.note?.trim()].filter(Boolean).join("\n\n");
  const effectiveSubject = posTicketContext
    ? (payload.type === "RETURN" ? "Doi tra san pham" : "Yeu cau bao hanh")
    : subject;
  const effectiveMessage = posTicketContext
    ? [
        `Don POS: #${posTicketContext.posOrder.id}`,
        `San pham: ${posTicketContext.orderItem.product?.name || "-"}`,
        `SKU: ${posTicketContext.orderItem.product?.sku || "-"}`,
        `So luong da mua: ${posTicketContext.orderItem.quantity}`,
        "",
        "Ly do:",
        payload.reason?.trim() || "-",
      ].join("\n")
    : message;

  const created = await repo.createCustomerTicket({
    customerId: posTicketContext ? posTicketContext.posOrder.customerId : payload.customerId,
    branchId: posTicketContext ? posTicketContext.posOrder.branchId : payload.branchId,
    orderId: posTicketContext ? undefined : payload.orderId,
    posOrderId: posTicketContext ? posTicketContext.posOrder.id : payload.posOrderId,
    productId: posTicketContext ? posTicketContext.orderItem.productId : payload.productId,
    type: requestedType,
    subject: effectiveSubject,
    message: effectiveMessage,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "customer-ticket.create",
    description: `Created customer ticket #${created.id}`,
    newValue: { id: created.id, type: created.type, status: created.status },
  });

  return normalizeTicket(created);
}

async function updateCustomerTicketStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const branchIds = getCustomerTicketBranchIds(scope);
  const roleName = getRoleName(scope);
  const tickets = await repo.listCustomerTickets({
    branchIds,
    status: undefined,
    type: undefined,
    includeUnassigned: [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR].includes(roleName),
  });
  const visibleTickets = filterTicketsForRole(roleName, tickets.map(normalizeTicket));
  const existed = visibleTickets.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Customer ticket not found", code: "RESOURCE_NOT_FOUND" };

  if (["SERVICE_REVIEWING", "WAITING_CUSTOMER", "RESOLVED", "CLOSED", "CANCELLED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR], "Only service or supervisor can update service ticket status");
  }

  if (["ESCALATED_TO_TECH", "TECH_REVIEWING"].includes(payload.status)) {
    assertRole(roleName, [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR], "Only service, tech or supervisor can escalate technical tickets");
  }

  assertStatusTransition(existed.status, payload.status, {
    OPEN: ["SERVICE_REVIEWING", "ESCALATED_TO_TECH", "CANCELLED"],
    SERVICE_REVIEWING: ["ESCALATED_TO_TECH", "WAITING_CUSTOMER", "RESOLVED", "CANCELLED"],
    ESCALATED_TO_TECH: ["TECH_REVIEWING", "WAITING_CUSTOMER", "RESOLVED", "CANCELLED"],
    TECH_REVIEWING: ["WAITING_CUSTOMER", "RESOLVED", "CANCELLED"],
    WAITING_CUSTOMER: ["SERVICE_REVIEWING", "TECH_REVIEWING", "RESOLVED", "CANCELLED"],
    RESOLVED: ["CLOSED"],
  });

  const updated = await repo.updateCustomerTicketStatus(id, {
    status: payload.status,
    actorId: userId,
    resolution: payload.resolution,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "customer-ticket.status.update",
    description: `Updated ticket #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status, resolution: payload.resolution || null },
  });

  return updated;
}

function mapProcurementRequest(item) {
  return {
    ...item,
    items: item.items.map((row) => ({
      ...row,
      estimatedImportPrice: toNumber(row.estimatedImportPrice),
    })),
  };
}

async function listProcurementRequests(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listProcurementRequests({
    branchIds,
    status: query.status,
  });

  return items.map(mapProcurementRequest);
}

async function getProcurementRequestDetail(userId, id) {
  const rows = await listProcurementRequests(userId);
  const request = rows.find((row) => Number(row.id) === Number(id));
  if (!request) throw { status: 404, message: "Procurement request not found", code: "RESOURCE_NOT_FOUND" };
  return request;
}

async function listStocktakingDiscrepancies(userId) {
  const { branchIds } = await getScope(userId);
  return repo.listStocktakingDiscrepancies({ branchIds });
}

async function reportStocktakingDiscrepancy(userId, stocktakingId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF], "Only warehouse staff can report stocktaking discrepancy workflow");
  const stocktakings = await repo.listStocktakings({ branchIds, status: undefined });
  const existed = stocktakings.find((item) => Number(item.id) === Number(stocktakingId));
  if (!existed) throw { status: 404, message: "Stocktaking not found", code: "RESOURCE_NOT_FOUND" };
  if (!existed.items.some((item) => Number(item.actualQuantity) !== Number(item.systemQuantity))) {
    throw { status: 400, message: "Stocktaking has no discrepancy to report", code: "VALIDATION_ERROR" };
  }

  const reported = await repo.reportStocktakingDiscrepancy({
    stocktakingId,
    actorId: userId,
    severity: payload.severity,
    note: payload.note,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "stocktaking.discrepancy.report",
    description: `Reported discrepancy workflow for stocktaking #${stocktakingId}`,
    newValue: reported,
  });

  return reported;
}

async function reviewStocktakingDiscrepancy(userId, stocktakingId, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER, ROLES.BOD], "Only approvers can review stocktaking discrepancies");
  const reviewed = await repo.reviewStocktakingDiscrepancy({
    stocktakingId,
    actorId: userId,
    decision: payload.decision,
    note: payload.note,
  });
  if (!reviewed) throw { status: 404, message: "Stocktaking not found", code: "RESOURCE_NOT_FOUND" };

  await recordAudit({
    userId,
    module: "workbench",
    action: "stocktaking.discrepancy.review",
    description: `Reviewed discrepancy workflow for stocktaking #${stocktakingId}`,
    newValue: reviewed,
  });

  return reviewed;
}

async function getStaffSalesReport(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.getStaffSalesReport({
    branchIds,
    branchId: query.branchId,
    limit: query.limit,
  });
}

async function getBranchPerformanceReport(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.getBranchPerformanceReport({
    branchIds,
    limit: query.limit,
  });
}

async function getSlowMovingInventoryReport(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.getSlowMovingInventoryReport({
    branchIds,
    daysWithoutMovement: query.daysWithoutMovement,
    limit: query.limit,
  });
}

async function getFaultyProductAnalytics(userId) {
  const { branchIds } = await getScope(userId);
  return repo.getFaultyProductAnalytics({ branchIds });
}

async function listProcurementApprovalHistory(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listProcurementApprovalHistory({ branchIds, limit: query.limit });
}

async function listFaultyProductDecisionHistory(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listFaultyProductDecisionHistory({ branchIds, limit: query.limit });
}

async function createProcurementRequest(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  assertRole(roleName, [ROLES.WAREHOUSE_STAFF, ROLES.STORE_SUPERVISOR], "Chỉ Warehouse hoặc Supervisor được tạo yêu cầu nhập hàng");

  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));
  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  const initialStatus = roleName === ROLES.WAREHOUSE_STAFF
    ? "PENDING_SUPERVISOR_APPROVAL"
    : "SUPERVISOR_APPROVED";

  const created = await repo.createProcurementRequest({
    warehouseId: payload.warehouseId,
    supplierId: payload.supplierId,
    requestedBy: userId,
    actorId: userId,
    status: initialStatus,
    note: payload.note,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "procurement.create",
    description: `Created procurement request #${created.id}`,
    newValue: { id: created.id, status: created.status },
  });

  return mapProcurementRequest(created);
}

async function escalateFaultyProductToBod(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.OPERATIONS_MANAGER], "Only operations manager can escalate faulty stock to BOD");

  const items = await repo.listFaultyProducts({ branchIds, status: undefined });
  const existed = items.find((item) => Number(item.id) === Number(payload.faultyProductId));
  if (!existed) {
    throw { status: 404, message: "Faulty product not found", code: "RESOURCE_NOT_FOUND" };
  }

  const escalated = await repo.escalateFaultyProductToBod({
    faultyProductId: payload.faultyProductId,
    actorId: userId,
    note: payload.note,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "faulty-product.escalate",
    description: `Escalated faulty product #${payload.faultyProductId} to BOD`,
    oldValue: { status: existed.status },
    newValue: { escalated: true, note: payload.note || "" },
  });

  return escalated;
}

async function updateProcurementRequestStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const requests = await repo.listProcurementRequests({ branchIds, status: undefined });
  const existed = requests.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Procurement request not found", code: "RESOURCE_NOT_FOUND" };
  assertInventoryTransition("procurement", existed.status, payload.status);
  let sourcingSnapshot;
  if (payload.status === "WAITING_BOD_APPROVAL") {
    if (!payload.sourcingDecision) throw { status: 400, code: "SOURCING_DECISION_REQUIRED", message: "OPS phải ghi nhận kết quả kiểm tra nguồn trước khi trình BOD" };
    sourcingSnapshot = await repo.buildProcurementSourcingSnapshot((existed.items || []).map((item) => item.product?.id || item.productId), existed.warehouse.id);
    // The snapshot remains evidence for BOD. OPS may still escalate after a
    // previously selected source rejected the transfer.
  }

  if (payload.status === "CONFIRMED" && existed.paymentMethod !== "COD") {
    const hasSuccessfulPayment = (existed.payments || []).some((payment) => payment.status === "SUCCEEDED");
    if (!hasSuccessfulPayment) {
      throw { status: 409, code: "PAYMENT_REQUIRED", message: "Electronic payment must succeed before confirming the order" };
    }
  }
  if (payload.status === "BOD_APPROVED" && !existed.sourcingSnapshot) throw { status: 409, code: "SOURCING_SNAPSHOT_REQUIRED", message: "BOD cannot approve procurement without an Operations sourcing snapshot" };

  if (payload.status === "SUPERVISOR_APPROVED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR], "Only supervisor can approve branch procurement requests");
    assertStatusTransition(existed.status, payload.status, { PENDING_SUPERVISOR_APPROVAL: ["SUPERVISOR_APPROVED", "REJECTED", "CANCELLED"] });
  } else if (payload.status === "OPS_REVIEWING" || payload.status === "WAITING_BOD_APPROVAL") {
    const supervisorHandoff = payload.status === "OPS_REVIEWING" && existed.status === "PENDING_SUPERVISOR_APPROVAL";
    assertRole(roleName, supervisorHandoff ? [ROLES.STORE_SUPERVISOR] : [ROLES.OPERATIONS_MANAGER], supervisorHandoff ? "Only branch supervisor can approve this procurement" : "Only ops can review procurement requests");
    assertStatusTransition(existed.status, payload.status, {
      PENDING_SUPERVISOR_APPROVAL: ["OPS_REVIEWING"],
      SUPERVISOR_APPROVED: ["OPS_REVIEWING", "WAITING_BOD_APPROVAL", "REJECTED", "CANCELLED"],
      OPS_REVIEWING: ["WAITING_BOD_APPROVAL", "REJECTED", "CANCELLED"],
    });
  } else if (payload.status === "BOD_APPROVED") {
    assertRole(roleName, [ROLES.BOD], "Only BOD can approve supplier procurement");
    assertStatusTransition(existed.status, payload.status, { WAITING_BOD_APPROVAL: ["BOD_APPROVED", "REJECTED", "CANCELLED"] });
  } else if (payload.status === "REJECTED" || payload.status === "CANCELLED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER, ROLES.BOD], "Only approvers can reject/cancel procurement");
  }

  const updated = await repo.updateProcurementRequestStatus(id, {
    status: payload.status,
    actorId: userId,
    items: payload.items,
    sourcingSnapshot,
    sourcingDecision: payload.sourcingDecision,
    sourcingJustification: payload.sourcingJustification,
    shortageRequestIds: payload.shortageRequestIds,
    rejectionReason: payload.rejectionReason,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "procurement.status.update",
    description: `Updated procurement #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return mapProcurementRequest(updated);
}

async function getProcurementSourcingOptions(userId, id) {
  const scope = await getScope(userId);
  const roleName = getRoleName(scope);
  assertRole(roleName, [ROLES.OPERATIONS_MANAGER, ROLES.SYSTEM_ADMIN], "Only operations can review procurement sourcing");

  const requests = await repo.listProcurementRequests({ branchIds: scope.branchIds, status: undefined });
  const existed = requests.find((item) => Number(item.id) === Number(id));
  if (!existed) throw { status: 404, message: "Không tìm thấy yêu cầu nhập hàng", code: "RESOURCE_NOT_FOUND" };

  const snapshot = await repo.buildProcurementSourcingSnapshot(
    (existed.items || []).map((item) => item.product?.id || item.productId),
    existed.warehouse.id,
  );

  return {
    ...snapshot,
    availability: snapshot.availability.filter((row) => Number(row.transferableQuantity || 0) > 0),
    eligibleSources: getEligibleProcurementSources(existed, snapshot),
  };
}

function getEligibleProcurementSources(request, snapshot) {
  const requiredItems = (request.items || []).map((item) => ({
    productId: Number(item.product?.id || item.productId),
    product: item.product,
    requiredQuantity: Number(item.quantity || 0),
  }));
  const grouped = new Map();

  for (const row of snapshot.availability || []) {
    const warehouseId = Number(row.warehouseId);
    if (!grouped.has(warehouseId)) {
      grouped.set(warehouseId, {
        warehouseId,
        warehouse: row.warehouse,
        availabilityByProduct: new Map(),
      });
    }
    grouped.get(warehouseId).availabilityByProduct.set(Number(row.productId), row);
  }

  return [...grouped.values()]
    .filter((source) => requiredItems.every((item) => (
      Number(source.availabilityByProduct.get(item.productId)?.transferableQuantity || 0) >= item.requiredQuantity
    )))
    .map((source) => ({
      warehouseId: source.warehouseId,
      warehouse: source.warehouse,
      items: requiredItems.map((item) => ({
        productId: item.productId,
        product: item.product,
        requiredQuantity: item.requiredQuantity,
        transferableQuantity: Number(source.availabilityByProduct.get(item.productId)?.transferableQuantity || 0),
      })),
    }));
}

async function createProcurementInternalTransfer(userId, id, payload) {
  const scope = await getScope(userId);
  const roleName = getRoleName(scope);
  assertRole(roleName, [ROLES.OPERATIONS_MANAGER, ROLES.SYSTEM_ADMIN], "Chỉ OPS được chọn nguồn và tạo yêu cầu chuyển kho");

  const requests = await repo.listProcurementRequests({ branchIds: scope.branchIds, status: undefined });
  const existed = requests.find((item) => Number(item.id) === Number(id));
  if (!existed) throw { status: 404, message: "Không tìm thấy yêu cầu nhập hàng", code: "RESOURCE_NOT_FOUND" };
  if (!["SUPERVISOR_APPROVED", "OPS_REVIEWING"].includes(String(existed.status))) {
    throw { status: 409, message: "Yêu cầu này không còn chờ OPS chọn nguồn", code: "INVALID_WORKFLOW_STATE" };
  }

  const snapshot = await repo.buildProcurementSourcingSnapshot(
    (existed.items || []).map((item) => item.product?.id || item.productId),
    existed.warehouse.id,
  );
  const source = getEligibleProcurementSources(existed, snapshot)
    .find((item) => Number(item.warehouseId) === Number(payload.sourceWarehouseId));
  if (!source) {
    throw { status: 409, message: "Chi nhánh đã chọn không còn đủ toàn bộ số lượng yêu cầu. Hãy kiểm tra lại nguồn hàng", code: "INSUFFICIENT_INTERNAL_STOCK" };
  }

  const result = await repo.createProcurementInternalTransfer({
    procurementRequestId: existed.id,
    sourceWarehouseId: source.warehouseId,
    actorId: userId,
    sourcingSnapshot: snapshot,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "procurement.internal-transfer.create",
    description: `Created transfer #${result.transfer.id} from procurement request #${existed.id}`,
    oldValue: { status: existed.status },
    newValue: { status: result.procurementRequest.status, transferId: result.transfer.id, sourceWarehouseId: source.warehouseId },
  });

  return result;
}

async function listNotifications(userId, query = {}) {
  await getScope(userId);
  return repo.listNotifications({
    userId,
    unreadOnly: query.unreadOnly === true || query.unreadOnly === "true",
    limit: query.limit,
  });
}

async function markNotificationRead(userId, id) {
  await getScope(userId);
  const notification = await repo.markNotificationRead({ userId, id });

  if (!notification) {
    throw { status: 404, message: "Notification not found", code: "RESOURCE_NOT_FOUND" };
  }

  return notification;
}

async function markAllNotificationsRead(userId) {
  await getScope(userId);
  return repo.markAllNotificationsRead({ userId });
}

async function sendBranchReport(userId, payload = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.STORE_SUPERVISOR], "Only store supervisor can send branch reports");

  const branches = await repo.listBranchesByScope({ branchIds });
  const primaryBranch = branches[0];
  if (!primaryBranch) {
    throw { status: 400, message: "Supervisor is not assigned to any branch", code: "VALIDATION_ERROR" };
  }

  const [overview, posOrders, onlineOrders, faultyProducts, stocktakings] = await Promise.all([
    repo.getOverview({ branchIds }),
    repo.listPosOrders({ branchIds, status: undefined }),
    repo.listOnlineOrders({ branchIds, status: undefined }),
    repo.listFaultyProducts({ branchIds, status: undefined }),
    repo.listStocktakings({ branchIds, status: undefined }),
  ]);

  const statusCounts = onlineOrders.reduce((accumulator, item) => {
    const key = String(item.status || "UNKNOWN");
    accumulator[key] = (accumulator[key] || 0) + 1;
    return accumulator;
  }, {});

  const summary = {
    branchName: primaryBranch.name,
    posRevenue: toNumber(overview.posRevenue),
    onlineRevenue: toNumber(overview.onlineRevenue),
    posOrders: posOrders.length,
    onlineOrders: onlineOrders.length,
    faultyProducts: faultyProducts.length,
    pendingTransfers: overview.pendingTransfers || 0,
    stocktakingDrafts: overview.stocktakingDrafts || 0,
    submittedStocktakings: stocktakings.filter((item) => item.status === "SUBMITTED").length,
    orderStatusCounts: statusCounts,
  };

  const report = await repo.sendBranchReport({
    branchId: primaryBranch.id,
    actorId: userId,
    summary,
    note: payload.note,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "branch-report.send",
    description: `Sent branch report for ${primaryBranch.name}`,
    newValue: { branchId: primaryBranch.id, ...summary, note: payload.note || null },
  });

  return report;
}

async function getBodSummary(userId) {
  const { branchIds } = await getScope(userId);
  return repo.getBodSummary({ branchIds });
}

async function getPosOrderInvoice(userId, id) {
  const { branchIds } = await getScope(userId);
  const invoice = await repo.getPosOrderInvoice({ branchIds, id });
  if (!invoice) {
    throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };
  }

  return {
    ...normalizePosOrderPayload(invoice),
    items: invoice.items.map((item) => ({
      ...item,
      price: toNumber(item.price),
      lineTotal: toNumber(item.price) * Number(item.quantity || 0),
    })),
  };
}

async function exportPosOrderInvoice(userId, id, format = "pdf") {
  const invoice = await getPosOrderInvoice(userId, id);
  const fileName = `pos-invoice-${invoice.id}.${format}`;

  if (format === "txt") {
    return {
      fileName,
      mimeType: "text/plain; charset=utf-8",
      body: buildInvoiceText(invoice),
    };
  }

  if (format === "html") {
    return {
      fileName,
      mimeType: "text/html; charset=utf-8",
      body: buildInvoiceHtml(invoice),
    };
  }

  return {
    fileName,
    mimeType: "application/pdf",
    body: buildSimplePdf(buildInvoiceText(invoice).split("\n")),
  };
}

export {
  cancelPosOrder,
  createCustomer,
  createFaultyProduct,
  createPosSale,
  createCustomerTicket,
  createProcurementRequest,
  createStocktaking,
  createTransferRequest,
  assignTransferReceiver,
  completeWarehousePickRequest,
  escalateFaultyProductToBod,
  getBranchPerformanceReport,
  getOverview,
  getProcurementSourcingOptions,
  getProcurementRequestDetail,
  getTransferDetail,
  createProcurementInternalTransfer,
  getBodSummary,
  getCustomerCareHistory,
  getFaultyProductAnalytics,
  listFaultyProductDecisionHistory,
  getPosOrderInvoice,
  exportPosOrderInvoice,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listCustomers,
  listCustomerTickets,
  listBranches,
  listFaultyProducts,
  listImportReceipts,
  listInventoryAllocations,
  listInventory,
  listLowStockAlerts,
  listInventoryHistory,
  listNotifications,
  listOnlineOrders,
  listPosOrders,
  listProcurementApprovalHistory,
  listProcurementRequests,
  listStocktakingDiscrepancies,
  listStocktakings,
  listTransfers,
  listTransferReceiverOptions,
  listWarehouses,
  listWarehousePickRequests,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
  resolveTransferDiscrepancy,
  actOnInventoryAllocation,
  updateCustomer,
  markNotificationRead,
  markAllNotificationsRead,
  sendBranchReport,
  updateOnlineOrderDetails,
  updateOnlineOrderStatus,
  updatePosOrderStatus,
  updateCustomerTicketStatus,
  updateFaultyProductStatus,
  updateStocktakingStatus,
  updateProcurementRequestStatus,
  updateTransferStatus,
};
