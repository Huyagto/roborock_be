import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";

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

async function listTransfers(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listTransfers({
    branchIds,
    status: query.status,
  });
}

async function createTransferRequest(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF, ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only warehouse, supervisor or ops can create transfer requests");
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.fromWarehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  if (!allowedWarehouseIds.has(Number(payload.toWarehouseId)) && branchIds !== null) {
    throw { status: 403, message: "Destination warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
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

  if (payload.status === "APPROVED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR], "Only store supervisor can approve branch transfer requests");
    assertStatusTransition(existed.status, payload.status, { PENDING: ["APPROVED", "REJECTED", "CANCELLED"] });
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) {
      throw { status: 403, message: "Supervisor can only approve requests from their managed branch", code: "PERMISSION_DENIED" };
    }
  } else if (payload.status === "COMPLETED") {
    assertRole(roleName, [ROLES.OPERATIONS_MANAGER], "Only operations manager can complete inter-branch transfers");
    assertStatusTransition(existed.status, payload.status, { APPROVED: ["COMPLETED", "CANCELLED"] });
  } else if (payload.status === "REJECTED" || payload.status === "CANCELLED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only supervisor or ops can reject/cancel transfer requests");
  }

  const updated = await repo.updateTransferRequestStatus(id, {
    status: payload.status,
    actorId: userId,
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

async function createImportReceipt(userId, payload) {
  const { branchIds } = await getScope(userId);
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  return mapImportReceipt(await repo.createImportReceipt({
    warehouseId: payload.warehouseId,
    supplierId: payload.supplierId,
    createdBy: userId,
    note: payload.note,
    items: payload.items,
  }));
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

async function listFaultyProducts(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listFaultyProducts({
    branchIds,
    status: query.status,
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

  if (["REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR], "Only tech or supervisor can update faulty product workflow");
  }

  if (payload.status === "WARRANTY") {
    assertRole(roleName, [ROLES.TECHNICAL_STAFF], "Only technical staff can classify supplier warranty fault");
  }

  const updated = await repo.updateFaultyProductStatus(id, {
    status: payload.status,
    resolvedBy: userId,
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

async function listShifts(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listShifts({
    branchIds,
    status: query.status,
  }).then((items) =>
    items.map((item) => ({
      ...item,
      totalRevenue: toNumber(item.totalRevenue),
    })),
  );
}

async function openShift(userId, payload) {
  const { branchIds } = await getScope(userId);
  if (branchIds !== null && !branchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Branch is outside your scope", code: "PERMISSION_DENIED" };
  }

  return repo.openShift({
    branchId: payload.branchId,
    name: payload.name,
    openedBy: userId,
  });
}

async function closeShift(userId, id) {
  const { branchIds } = await getScope(userId);
  const shifts = await repo.listShifts({ branchIds, status: undefined });
  const existed = shifts.find((item) => Number(item.id) === Number(id));

  if (!existed) {
    throw { status: 404, message: "Shift not found", code: "RESOURCE_NOT_FOUND" };
  }

  return repo.closeShift(id, { closedBy: userId });
}

async function listPosOrders(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listPosOrders({
    branchIds,
    status: query.status,
  });

  return items.map((item) => ({
    ...item,
    totalAmount: toNumber(item.totalAmount),
    items: item.items.map((row) => ({
      ...row,
      price: toNumber(row.price),
    })),
  }));
}

async function createPosSale(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.POS_STAFF], "Only POS staff can create POS sales");
  if (branchIds !== null && !branchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Branch is outside your scope", code: "PERMISSION_DENIED" };
  }

  const openShifts = await repo.listShifts({ branchIds, status: "OPEN" });
  const shift = openShifts.find((item) => Number(item.id) === Number(payload.shiftId));
  if (!shift) throw { status: 400, message: "Open shift is required for POS sale", code: "VALIDATION_ERROR" };

  const created = await repo.createPosSale({
    branchId: payload.branchId,
    shiftId: payload.shiftId,
    staffId: userId,
    paymentMethod: payload.paymentMethod,
    note: payload.note,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "pos.sale.create",
    description: `Created POS order #${created.id}`,
    newValue: { id: created.id, status: created.status, totalAmount: toNumber(created.totalAmount) },
  });

  return {
    ...created,
    totalAmount: toNumber(created.totalAmount),
    items: created.items.map((row) => ({ ...row, price: toNumber(row.price) })),
  };
}

async function updatePosOrderStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.POS_STAFF, ROLES.STORE_SUPERVISOR], "Only POS staff or supervisor can update POS order status");
  const orders = await repo.listPosOrders({ branchIds, status: undefined });
  const existed = orders.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };

  if (payload.status === "COMPLETED") {
    throw { status: 400, message: "POS completion must be confirmed by warehouse pick flow", code: "INVALID_WORKFLOW_TRANSITION" };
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

  return {
    ...updated,
    totalAmount: toNumber(updated.totalAmount),
    items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
  };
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
  const requests = await repo.listWarehousePickRequests({ branchIds });
  const existed = requests.find((item) => item.type === type && Number(item.id) === Number(id));
  if (!existed) throw { status: 404, message: "Warehouse pick request not found", code: "RESOURCE_NOT_FOUND" };

  if (type === "pos") {
    const updated = await repo.completePosPickRequest(id, { actorId: userId });
    return {
      type: "pos",
      ...updated,
      totalAmount: toNumber(updated.totalAmount),
      items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    };
  }

  if (type === "online") {
    const updated = await repo.completeOnlinePickRequest(id, { actorId: userId });
    return {
      type: "online",
      ...updated,
      totalAmount: toNumber(updated.totalAmount),
      items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
      payments: updated.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
    };
  }

  throw { status: 400, message: "Invalid pick request type", code: "VALIDATION_ERROR" };
}

async function listOnlineOrders(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listOnlineOrders({ branchIds, status: query.status });

  return items.map((item) => ({
    ...item,
    totalAmount: toNumber(item.totalAmount),
    items: item.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    payments: item.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  }));
}

async function updateOnlineOrderStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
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
    SHIPPING: ["DELIVERED", "CANCELLED"],
  });

  const updated = await repo.updateOnlineOrderStatus(id, { status: payload.status, actorId: userId });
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
    items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    payments: updated.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  };
}

async function listCustomers(userId, query = {}) {
  await getScope(userId);
  const customers = await repo.listCustomers(query);
  return customers.map((customer) => ({
    ...customer,
    orders: customer.orders.map((order) => ({ ...order, totalAmount: toNumber(order.totalAmount) })),
  }));
}

async function listCustomerTickets(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listCustomerTickets({
    branchIds,
    status: query.status,
    type: query.type,
  });
}

async function createCustomerTicket(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(
    getRoleName(scope),
    [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.POS_STAFF, ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR],
    "Only branch staff can create customer tickets from workbench",
  );

  if (payload.branchId && branchIds !== null && !branchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Branch is outside your scope", code: "PERMISSION_DENIED" };
  }

  const created = await repo.createCustomerTicket({
    customerId: payload.customerId,
    branchId: payload.branchId,
    orderId: payload.orderId,
    posOrderId: payload.posOrderId,
    productId: payload.productId,
    type: payload.type,
    subject: payload.subject,
    message: payload.message,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "customer-ticket.create",
    description: `Created customer ticket #${created.id}`,
    newValue: { id: created.id, type: created.type, status: created.status },
  });

  return created;
}

async function updateCustomerTicketStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const tickets = await repo.listCustomerTickets({ branchIds, status: undefined, type: undefined });
  const existed = tickets.find((item) => Number(item.id) === Number(id));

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

async function createProcurementRequest(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF, ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only warehouse, supervisor or ops can create procurement requests");

  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));
  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  const created = await repo.createProcurementRequest({
    warehouseId: payload.warehouseId,
    supplierId: payload.supplierId,
    requestedBy: userId,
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

async function updateProcurementRequestStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const requests = await repo.listProcurementRequests({ branchIds, status: undefined });
  const existed = requests.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Procurement request not found", code: "RESOURCE_NOT_FOUND" };

  if (payload.status === "SUPERVISOR_APPROVED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR], "Only supervisor can approve branch procurement requests");
    assertStatusTransition(existed.status, payload.status, { PENDING_SUPERVISOR_APPROVAL: ["SUPERVISOR_APPROVED", "REJECTED", "CANCELLED"] });
  } else if (payload.status === "OPS_REVIEWING" || payload.status === "WAITING_BOD_APPROVAL") {
    assertRole(roleName, [ROLES.OPERATIONS_MANAGER], "Only ops can review procurement requests");
    assertStatusTransition(existed.status, payload.status, {
      SUPERVISOR_APPROVED: ["OPS_REVIEWING", "WAITING_BOD_APPROVAL", "REJECTED", "CANCELLED"],
      OPS_REVIEWING: ["WAITING_BOD_APPROVAL", "REJECTED", "CANCELLED"],
    });
  } else if (payload.status === "BOD_APPROVED") {
    assertRole(roleName, [ROLES.BOD], "Only BOD can approve supplier procurement");
    assertStatusTransition(existed.status, payload.status, { WAITING_BOD_APPROVAL: ["BOD_APPROVED", "REJECTED", "CANCELLED"] });
  } else if (payload.status === "COMPLETED") {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only warehouse can complete approved procurement receipts");
    assertStatusTransition(existed.status, payload.status, { BOD_APPROVED: ["COMPLETED"] });
  } else if (payload.status === "REJECTED" || payload.status === "CANCELLED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER, ROLES.BOD], "Only approvers can reject/cancel procurement");
  }

  const updated = await repo.updateProcurementRequestStatus(id, {
    status: payload.status,
    actorId: userId,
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

async function getBdoSummary(userId) {
  const { branchIds } = await getScope(userId);
  return repo.getBdoSummary({ branchIds });
}

export {
  closeShift,
  createFaultyProduct,
  createImportReceipt,
  createPosSale,
  createCustomerTicket,
  createProcurementRequest,
  createStocktaking,
  createTransferRequest,
  completeWarehousePickRequest,
  getOverview,
  getBdoSummary,
  listCustomers,
  listCustomerTickets,
  listBranches,
  listFaultyProducts,
  listImportReceipts,
  listInventory,
  listNotifications,
  listOnlineOrders,
  listPosOrders,
  listProcurementRequests,
  listShifts,
  listStocktakings,
  listTransfers,
  listWarehouses,
  listWarehousePickRequests,
  openShift,
  markNotificationRead,
  updateOnlineOrderStatus,
  updatePosOrderStatus,
  updateCustomerTicketStatus,
  updateFaultyProductStatus,
  updateProcurementRequestStatus,
  updateTransferStatus,
};
