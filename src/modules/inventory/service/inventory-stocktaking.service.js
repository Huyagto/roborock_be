import * as repo from "@/modules/inventory/repository/inventory.repository.js";
import { getScope } from "@/modules/inventory/service/inventory-scope.service.js";
import { recordAudit } from "@/shared/audit/audit.service.js";

function notFound() {
  throw {
    status: 404,
    message: "Không tìm thấy phiếu kiểm kê",
    code: "RESOURCE_NOT_FOUND",
  };
}

async function listStocktakings(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  return repo.listStocktakings({ branchIds, status: query.status });
}

async function getStocktaking(userId, id) {
  const { branchIds } = await getScope(userId);
  const stocktaking = await repo.getStocktakingById({ id, branchIds });
  if (!stocktaking) notFound();
  return stocktaking;
}

async function listStocktakingItems(userId, id, query = {}) {
  const { branchIds } = await getScope(userId);
  const result = await repo.listStocktakingItems({
    id,
    branchIds,
    page: query.page,
    pageSize: query.pageSize,
    search: query.search,
    filter: query.filter,
  });
  if (!result) notFound();
  return result;
}

async function createStocktaking(userId, payload) {
  const { branchIds } = await getScope(userId);
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(
    allowedWarehouses.map((warehouse) => warehouse.id),
  );
  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw {
      status: 403,
      message: "Kho không thuộc phạm vi chi nhánh được phân công",
      code: "PERMISSION_DENIED",
    };
  }

  const created = await repo.createStocktaking({
    warehouseId: payload.warehouseId,
    createdBy: userId,
    note: payload.note,
  });
  await recordAudit({
    userId,
    module: "inventory",
    action: "stocktaking.create",
    description: `Tạo phiếu kiểm kê ${created.code}`,
    newValue: {
      stocktakingId: created.id,
      warehouseId: created.warehouse?.id,
      totalItems: created.summary?.totalItems,
    },
  });
  return created;
}

async function saveStocktakingItems(userId, id, payload) {
  const { branchIds } = await getScope(userId);
  const result = await repo.saveStocktakingItems({
    id,
    branchIds,
    actorId: userId,
    items: payload.items,
  });
  if (!result) notFound();

  await recordAudit({
    userId,
    module: "inventory",
    action: "stocktaking.items.save",
    description: `Lưu ${result.changes.length} dòng kiểm kê của phiếu #${id}`,
    oldValue: result.changes.map((change) => ({
      itemId: change.itemId,
      productId: change.productId,
      ...change.oldValue,
    })),
    newValue: result.changes.map((change) => ({
      itemId: change.itemId,
      productId: change.productId,
      ...change.newValue,
    })),
  });
  return result;
}

async function updateStocktakingStatus(userId, id, payload) {
  const { branchIds } = await getScope(userId);
  const before = await repo.getStocktakingById({ id, branchIds });
  if (!before) notFound();

  let updated;
  if (payload.status === "COUNTING") {
    updated = await repo.startLegacyStocktaking({ id, branchIds });
  } else if (payload.status === "SUBMITTED") {
    updated = await repo.submitStocktaking({ id, branchIds, actorId: userId });
  } else if (payload.status === "REJECTED") {
    updated = await repo.cancelStocktaking({
      id,
      branchIds,
      actorId: userId,
      note: payload.note,
    });
  } else {
    throw {
      status: 400,
      code: "STOCKTAKING_STATUS_ACTION_INVALID",
      message: "Hãy xử lý chênh lệch theo từng mặt hàng trong chi tiết phiếu",
    };
  }
  if (!updated) notFound();

  await recordAudit({
    userId,
    module: "inventory",
    action: payload.status === "REJECTED"
      ? "stocktaking.cancel"
      : "stocktaking.status.update",
    description: `Chuyển phiếu kiểm kê #${id} từ ${before.status} sang ${updated.status}`,
    oldValue: { status: before.status, summary: before.summary },
    newValue: {
      status: updated.status,
      summary: updated.summary,
      ...(payload.status === "REJECTED" ? { reason: payload.note } : {}),
    },
  });
  return updated;
}

async function reviewStocktakingItem(userId, id, payload) {
  const { branchIds } = await getScope(userId);
  const result = await repo.reviewStocktakingItem({
    id,
    branchIds,
    actorId: userId,
    itemId: payload.itemId,
    decision: payload.decision,
    note: payload.note,
    version: payload.version,
  });
  if (!result) notFound();

  await recordAudit({
    userId,
    module: "inventory",
    action: "stocktaking.item.review",
    description: `${payload.decision === "CONFIRM" ? "Xác nhận" : "Yêu cầu đếm lại"} mặt hàng #${payload.itemId} của phiếu #${id}`,
    oldValue: {
      itemId: result.previousItem.id,
      systemQuantity: result.previousItem.systemQuantity,
      actualQuantity: result.previousItem.actualQuantity,
      difference: result.previousItem.difference,
      status: result.previousItem.status,
      version: result.previousItem.version,
    },
    newValue: {
      itemId: result.item.id,
      systemQuantity: result.item.systemQuantity,
      actualQuantity: result.item.actualQuantity,
      difference: result.item.difference,
      status: result.item.status,
      reviewNote: result.item.reviewNote,
      version: result.item.version,
      inventoryChanged: result.inventoryChanged,
      completed: result.completed,
    },
  });
  return result;
}

export {
  createStocktaking,
  getStocktaking,
  listStocktakingItems,
  listStocktakings,
  reviewStocktakingItem,
  saveStocktakingItems,
  updateStocktakingStatus,
};
