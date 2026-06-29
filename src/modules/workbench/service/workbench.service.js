import * as repo from "@/modules/workbench/repository/workbench.repository.js";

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
  const { branchIds } = await getScope(userId);
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.fromWarehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  if (!allowedWarehouseIds.has(Number(payload.toWarehouseId)) && branchIds !== null) {
    throw { status: 403, message: "Destination warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  return repo.createTransferRequest({
    requestedBy: userId,
    fromWarehouseId: payload.fromWarehouseId,
    toWarehouseId: payload.toWarehouseId,
    note: payload.note,
    items: payload.items,
  });
}

async function updateTransferStatus(userId, id, payload) {
  const { branchIds } = await getScope(userId);
  const transfers = await repo.listTransfers({ branchIds, status: undefined });
  const existed = transfers.find((item) => Number(item.id) === Number(id));

  if (!existed) {
    throw { status: 404, message: "Transfer not found", code: "RESOURCE_NOT_FOUND" };
  }

  return repo.updateTransferRequestStatus(id, {
    status: payload.status,
    actorId: userId,
  });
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
  const { branchIds } = await getScope(userId);
  const items = await repo.listFaultyProducts({ branchIds, status: undefined });
  const existed = items.find((item) => Number(item.id) === Number(id));

  if (!existed) {
    throw { status: 404, message: "Faulty product not found", code: "RESOURCE_NOT_FOUND" };
  }

  return repo.updateFaultyProductStatus(id, {
    status: payload.status,
    resolvedBy: userId,
  });
}

async function createFaultyProduct(userId, payload) {
  const { branchIds } = await getScope(userId);
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  return repo.createFaultyProduct({
    warehouseId: payload.warehouseId,
    productId: payload.productId,
    reportedBy: userId,
    quantity: payload.quantity,
    reason: payload.reason,
  });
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
  const { branchIds } = await getScope(userId);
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

  return {
    ...created,
    totalAmount: toNumber(created.totalAmount),
    items: created.items.map((row) => ({ ...row, price: toNumber(row.price) })),
  };
}

async function updatePosOrderStatus(userId, id, payload) {
  const { branchIds } = await getScope(userId);
  const orders = await repo.listPosOrders({ branchIds, status: undefined });
  const existed = orders.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };

  const updated = await repo.updatePosOrderStatus(id, { status: payload.status });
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
  const { branchIds } = await getScope(userId);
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
  const { branchIds } = await getScope(userId);
  const orders = await repo.listOnlineOrders({ branchIds, status: undefined });
  const existed = orders.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Order not found", code: "RESOURCE_NOT_FOUND" };

  const updated = await repo.updateOnlineOrderStatus(id, { status: payload.status, actorId: userId });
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

async function getBdoSummary(userId) {
  const { branchIds } = await getScope(userId);
  return repo.getBdoSummary({ branchIds });
}

export {
  closeShift,
  createFaultyProduct,
  createImportReceipt,
  createPosSale,
  createStocktaking,
  createTransferRequest,
  completeWarehousePickRequest,
  getOverview,
  getBdoSummary,
  listCustomers,
  listBranches,
  listFaultyProducts,
  listImportReceipts,
  listInventory,
  listOnlineOrders,
  listPosOrders,
  listShifts,
  listStocktakings,
  listTransfers,
  listWarehouses,
  listWarehousePickRequests,
  openShift,
  updateOnlineOrderStatus,
  updatePosOrderStatus,
  updateFaultyProductStatus,
  updateTransferStatus,
};
