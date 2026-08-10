import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  notifyRole,
  notifyUsers,
} from "@/shared/notifications/operational-notification.repository.js";
import { OPERATIONAL_TRANSACTION_OPTIONS } from "@/shared/persistence/operational-transaction-options.js";

const TERMINAL_STOCKTAKING_STATUSES = ["POSTED", "REJECTED"];
const COUNTED_ITEM_STATUSES = ["MATCHED", "DISCREPANCY", "ADJUSTED"];

const STOCKTAKING_HEADER_SELECT = {
  id: true,
  status: true,
  note: true,
  version: true,
  createdAt: true,
  submittedAt: true,
  reviewedAt: true,
  confirmedAt: true,
  postedAt: true,
  reviewedBy: true,
  postedBy: true,
  warehouse: {
    select: {
      id: true,
      name: true,
      branch: { select: { id: true, name: true } },
    },
  },
  creator: { select: { id: true, fullName: true, email: true } },
  confirmer: { select: { id: true, fullName: true, email: true } },
};

const STOCKTAKING_ITEM_SELECT = {
  id: true,
  stocktakingId: true,
  productId: true,
  systemQuantity: true,
  actualQuantity: true,
  difference: true,
  note: true,
  status: true,
  countedAt: true,
  reviewedAt: true,
  reviewNote: true,
  inventoryUpdatedAtSnapshot: true,
  version: true,
  product: { select: { id: true, name: true, sku: true } },
  counter: { select: { id: true, fullName: true, email: true } },
  reviewer: { select: { id: true, fullName: true, email: true } },
};

function stocktakingCode(id) {
  return `KK-${String(id).padStart(6, "0")}`;
}

function scopeWhere(id, branchIds) {
  return {
    id: Number(id),
    ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
  };
}

function emptySummary() {
  return {
    totalItems: 0,
    countedItems: 0,
    uncheckedItems: 0,
    matchedItems: 0,
    discrepancyItems: 0,
    shortageItems: 0,
    excessItems: 0,
    recountItems: 0,
    adjustedItems: 0,
    pendingReviewItems: 0,
    progressPercent: 0,
  };
}

function summarizeItems(items) {
  const summary = emptySummary();
  for (const item of items) {
    const count = Number(item._count?._all || 1);
    summary.totalItems += count;
    if (COUNTED_ITEM_STATUSES.includes(item.status)) summary.countedItems += count;
    if (item.status === "UNCHECKED") summary.uncheckedItems += count;
    if (item.status === "MATCHED") summary.matchedItems += count;
    if (item.status === "RECOUNT_REQUIRED") summary.recountItems += count;
    if (item.status === "ADJUSTED") summary.adjustedItems += count;
    if (item.status === "DISCREPANCY") summary.pendingReviewItems += count;

    const difference = item.difference == null ? 0 : Number(item.difference);
    if (difference !== 0) summary.discrepancyItems += count;
    if (difference < 0) summary.shortageItems += count;
    if (difference > 0) summary.excessItems += count;
  }
  summary.progressPercent = summary.totalItems
    ? Math.round((summary.countedItems / summary.totalItems) * 100)
    : 0;
  return summary;
}

async function getSummary(client, stocktakingId) {
  const items = await client.stocktakingItem.findMany({
    where: { stocktakingId: Number(stocktakingId) },
    select: { status: true, difference: true },
  });
  return summarizeItems(items);
}

async function getStocktakingById({ client = prisma, id, branchIds }) {
  const stocktaking = await client.stocktaking.findFirst({
    where: scopeWhere(id, branchIds),
    select: STOCKTAKING_HEADER_SELECT,
  });
  if (!stocktaking) return null;
  return {
    ...stocktaking,
    code: stocktakingCode(stocktaking.id),
    summary: await getSummary(client, stocktaking.id),
  };
}

async function listStocktakings({ branchIds, status }) {
  const rows = await prisma.stocktaking.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(status ? { status } : {}),
    },
    select: STOCKTAKING_HEADER_SELECT,
    orderBy: { createdAt: "desc" },
    take: 80,
  });
  if (!rows.length) return [];

  const grouped = await prisma.stocktakingItem.groupBy({
    by: ["stocktakingId", "status", "difference"],
    where: { stocktakingId: { in: rows.map((row) => row.id) } },
    _count: { _all: true },
  });
  const summaries = new Map(rows.map((row) => [row.id, emptySummary()]));
  for (const group of grouped) {
    const summary = summaries.get(group.stocktakingId);
    const count = Number(group._count?._all || 0);
    summary.totalItems += count;
    if (COUNTED_ITEM_STATUSES.includes(group.status)) summary.countedItems += count;
    if (group.status === "UNCHECKED") summary.uncheckedItems += count;
    if (group.status === "MATCHED") summary.matchedItems += count;
    if (group.status === "RECOUNT_REQUIRED") summary.recountItems += count;
    if (group.status === "ADJUSTED") summary.adjustedItems += count;
    if (group.status === "DISCREPANCY") summary.pendingReviewItems += count;
    const difference = group.difference == null ? 0 : Number(group.difference);
    if (difference !== 0) summary.discrepancyItems += count;
    if (difference < 0) summary.shortageItems += count;
    if (difference > 0) summary.excessItems += count;
  }
  return rows.map((row) => {
    const summary = summaries.get(row.id);
    summary.progressPercent = summary.totalItems
      ? Math.round((summary.countedItems / summary.totalItems) * 100)
      : 0;
    return { ...row, code: stocktakingCode(row.id), summary };
  });
}

function itemFilterWhere(filter) {
  switch (filter) {
    case "UNCHECKED": return { status: "UNCHECKED" };
    case "CHECKED": return { status: { in: COUNTED_ITEM_STATUSES } };
    case "MATCHED": return { status: "MATCHED" };
    case "DISCREPANCY": return { difference: { not: 0 } };
    case "SHORTAGE": return { difference: { lt: 0 } };
    case "EXCESS": return { difference: { gt: 0 } };
    case "RECOUNT_REQUIRED": return { status: "RECOUNT_REQUIRED" };
    default: return {};
  }
}

async function listStocktakingItems({ id, branchIds, page, pageSize, search, filter }) {
  const normalizedSearch = String(search || "").trim();
  const numericSearch = /^\d+$/.test(normalizedSearch) ? Number(normalizedSearch) : null;
  const where = {
    stocktakingId: Number(id),
    ...itemFilterWhere(filter),
    ...(normalizedSearch
      ? {
          OR: [
            { product: { name: { contains: normalizedSearch, mode: "insensitive" } } },
            { product: { sku: { contains: normalizedSearch, mode: "insensitive" } } },
            ...(numericSearch ? [{ productId: numericSearch }] : []),
          ],
        }
      : {}),
  };
  const [stocktakingHeader, summaryGroups, totalItems, items] = await Promise.all([
    prisma.stocktaking.findFirst({
      where: scopeWhere(id, branchIds),
      select: STOCKTAKING_HEADER_SELECT,
    }),
    prisma.stocktakingItem.groupBy({
      by: ["status", "difference"],
      where: { stocktakingId: Number(id) },
      _count: { _all: true },
    }),
    prisma.stocktakingItem.count({ where }),
    prisma.stocktakingItem.findMany({
      where,
      select: STOCKTAKING_ITEM_SELECT,
      orderBy: [{ product: { name: "asc" } }, { id: "asc" }],
      skip: (Number(page) - 1) * Number(pageSize),
      take: Number(pageSize),
    }),
  ]);
  if (!stocktakingHeader) return null;

  return {
    stocktaking: {
      ...stocktakingHeader,
      code: stocktakingCode(stocktakingHeader.id),
      summary: summarizeItems(summaryGroups),
    },
    items,
    pagination: {
      page: Number(page),
      pageSize: Number(pageSize),
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / Number(pageSize))),
    },
  };
}

// TODO(stocktaking-serial): ProductSerial has no current warehouse/custody link,
// so serial presence cannot be reconciled reliably without extending that model.

async function createStocktaking({ warehouseId, createdBy, note }) {
  return prisma.$transaction(async (tx) => {
    const active = await tx.stocktaking.findFirst({
      where: {
        warehouseId: Number(warehouseId),
        status: { notIn: TERMINAL_STOCKTAKING_STATUSES },
      },
      select: { id: true },
    });
    if (active) {
      throw {
        status: 409,
        code: "STOCKTAKING_ALREADY_ACTIVE",
        message: `Kho đang có phiếu kiểm kê ${stocktakingCode(active.id)} chưa hoàn tất`,
      };
    }

    const inventoryRows = await tx.inventory.findMany({
      where: { warehouseId: Number(warehouseId) },
      select: { productId: true, availableQuantity: true, updatedAt: true },
      orderBy: { productId: "asc" },
    });
    if (!inventoryRows.length) {
      throw {
        status: 400,
        code: "STOCKTAKING_EMPTY_WAREHOUSE",
        message: "Kho chưa có danh mục sản phẩm để kiểm kê",
      };
    }

    const stocktaking = await tx.stocktaking.create({
      data: {
        warehouseId: Number(warehouseId),
        createdBy: Number(createdBy),
        note: note || null,
        status: "COUNTING",
      },
      select: STOCKTAKING_HEADER_SELECT,
    });
    await tx.stocktakingItem.createMany({
      data: inventoryRows.map((inventory) => ({
        stocktakingId: stocktaking.id,
        productId: inventory.productId,
        systemQuantity: Number(inventory.availableQuantity),
        actualQuantity: Number(inventory.availableQuantity),
        difference: null,
        status: "UNCHECKED",
        inventoryUpdatedAtSnapshot: inventory.updatedAt,
      })),
    });
    return {
      ...stocktaking,
      code: stocktakingCode(stocktaking.id),
      summary: { ...emptySummary(), totalItems: inventoryRows.length },
    };
  }, OPERATIONAL_TRANSACTION_OPTIONS);
}

async function saveStocktakingItems({ id, branchIds, actorId, items }) {
  return prisma.$transaction(async (tx) => {
    const stocktaking = await tx.stocktaking.findFirst({
      where: scopeWhere(id, branchIds),
      select: { id: true, status: true, warehouseId: true },
    });
    if (!stocktaking) return null;
    if (!["COUNTING", "RECOUNT_REQUIRED"].includes(stocktaking.status)) {
      throw {
        status: 409,
        code: "STOCKTAKING_LOCKED",
        message: "Phiếu đã gửi và không còn cho phép Warehouse chỉnh sửa",
      };
    }

    const itemIds = items.map((item) => Number(item.itemId));
    const currentItems = await tx.stocktakingItem.findMany({
      where: { stocktakingId: stocktaking.id, id: { in: itemIds } },
      select: STOCKTAKING_ITEM_SELECT,
    });
    if (currentItems.length !== itemIds.length) {
      throw {
        status: 400,
        code: "STOCKTAKING_ITEM_INVALID",
        message: "Có sản phẩm không thuộc phiếu kiểm kê này",
      };
    }

    const inventoryRows = await tx.inventory.findMany({
      where: {
        warehouseId: stocktaking.warehouseId,
        productId: { in: currentItems.map((item) => item.productId) },
      },
      select: { id: true, productId: true, availableQuantity: true, updatedAt: true },
    });
    const inventoryByProduct = new Map(inventoryRows.map((row) => [row.productId, row]));
    const currentById = new Map(currentItems.map((item) => [item.id, item]));
    const changes = [];

    for (const input of items) {
      const current = currentById.get(Number(input.itemId));
      const inventory = inventoryByProduct.get(current.productId);
      const startingRecount = current.status === "RECOUNT_REQUIRED";
      const editingRecount = stocktaking.status === "RECOUNT_REQUIRED"
        && current.reviewedAt
        && current.countedAt
        && current.countedAt.getTime() > current.reviewedAt.getTime();
      const editable = stocktaking.status === "COUNTING"
        ? ["UNCHECKED", "MATCHED", "DISCREPANCY"].includes(current.status)
        : startingRecount || editingRecount;

      if (!editable) {
        throw {
          status: 409,
          code: "STOCKTAKING_ITEM_LOCKED",
          message: `Sản phẩm ${current.product?.sku || current.productId} không còn được chỉnh sửa`,
        };
      }
      if (!inventory) {
        throw {
          status: 409,
          code: "INVENTORY_NOT_FOUND",
          message: `Không còn dòng tồn kho cho ${current.product?.sku || current.productId}`,
        };
      }
      if (Number(input.version) !== Number(current.version)) {
        throw {
          status: 409,
          code: "STOCKTAKING_ITEM_VERSION_CONFLICT",
          message: `Dòng ${current.product?.sku || current.productId} đã được người khác cập nhật`,
        };
      }

      const systemQuantity = startingRecount
        ? Number(inventory.availableQuantity)
        : Number(current.systemQuantity);
      const actualQuantity = Number(input.actualQuantity);
      const difference = actualQuantity - systemQuantity;
      const nextStatus = difference === 0 ? "MATCHED" : "DISCREPANCY";
      const updated = await tx.stocktakingItem.updateMany({
        where: { id: current.id, version: current.version },
        data: {
          systemQuantity,
          actualQuantity,
          difference,
          note: input.note || null,
          status: nextStatus,
          countedBy: Number(actorId),
          countedAt: new Date(),
          ...(stocktaking.status === "COUNTING"
            ? { reviewedBy: null, reviewedAt: null, reviewNote: null }
            : {}),
          inventoryUpdatedAtSnapshot: startingRecount
            ? inventory.updatedAt
            : current.inventoryUpdatedAtSnapshot,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        throw {
          status: 409,
          code: "STOCKTAKING_ITEM_VERSION_CONFLICT",
          message: `Dòng ${current.product?.sku || current.productId} vừa được cập nhật`,
        };
      }
      changes.push({
        itemId: current.id,
        productId: current.productId,
        oldValue: {
          systemQuantity: current.systemQuantity,
          actualQuantity: current.actualQuantity,
          difference: current.difference,
          note: current.note,
          status: current.status,
          version: current.version,
        },
        newValue: {
          systemQuantity,
          actualQuantity,
          difference,
          note: input.note || null,
          status: nextStatus,
          version: current.version + 1,
        },
      });
    }

    return {
      stocktaking: await getStocktakingById({ client: tx, id, branchIds }),
      items: await tx.stocktakingItem.findMany({
        where: { id: { in: itemIds } },
        select: STOCKTAKING_ITEM_SELECT,
        orderBy: { id: "asc" },
      }),
      changes,
    };
  }, OPERATIONAL_TRANSACTION_OPTIONS);
}

async function createShortageFromAdjustedItems(tx, stocktaking, actorId) {
  const code = `SR-ST-${stocktaking.id}`;
  const existing = await tx.stockShortageRequest.findUnique({
    where: { code },
    select: { id: true, code: true },
  });
  if (existing) return existing;

  const adjustedShortages = await tx.stocktakingItem.findMany({
    where: {
      stocktakingId: stocktaking.id,
      status: "ADJUSTED",
      difference: { lt: 0 },
    },
    select: {
      productId: true,
      systemQuantity: true,
      actualQuantity: true,
      difference: true,
    },
  });
  if (!adjustedShortages.length) return null;

  const shortageItems = adjustedShortages.map((item) => ({
    productId: item.productId,
    systemQuantitySnapshot: Number(item.systemQuantity),
    actualQuantitySnapshot: Number(item.actualQuantity),
    requestedQuantity: Math.abs(Number(item.difference)),
    approvedQuantity: Math.abs(Number(item.difference)),
  }));
  const shortage = await tx.stockShortageRequest.create({
    data: {
      code,
      branchId: stocktaking.warehouse.branch.id,
      warehouseId: stocktaking.warehouse.id,
      sourceType: "STOCKTAKING",
      status: "STORE_APPROVED",
      priority: "HIGH",
      requestedBy: stocktaking.createdBy,
      storeApprovedBy: Number(actorId),
      approvedAt: new Date(),
      reason: `Chênh lệch thiếu từ phiếu ${stocktakingCode(stocktaking.id)}`,
      items: { create: shortageItems },
      history: {
        create: {
          toStatus: "STORE_APPROVED",
          changedBy: Number(actorId),
          note: "Tự động tạo sau khi chênh lệch kiểm kê được xác nhận",
        },
      },
    },
    select: { id: true, code: true },
  });

  await tx.inventoryAlert.createMany({
    data: shortageItems.map((item) => ({
      warehouseId: stocktaking.warehouse.id,
      productId: item.productId,
      shortageRequestId: shortage.id,
      type: "STOCKTAKE_SHORTAGE",
      status: "LINKED_TO_REQUEST",
      detectedQuantity: item.actualQuantitySnapshot,
      threshold: item.systemQuantitySnapshot,
    })),
  });
  await notifyRole(tx, {
    roleName: ROLES.OPERATIONS_MANAGER,
    title: `Thiếu hàng sau kiểm kê ${code}`,
    message: `${stocktaking.warehouse.branch.name} có ${shortageItems.length} mặt hàng thiếu cần xử lý bổ sung.`,
    entityType: "STOCK_SHORTAGE_REQUEST",
    entityId: shortage.id,
  });
  return shortage;
}

async function submitStocktaking({ id, branchIds, actorId }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.stocktaking.findFirst({
      where: scopeWhere(id, branchIds),
      select: {
        id: true,
        status: true,
        version: true,
        createdBy: true,
        submittedAt: true,
        warehouse: {
          select: {
            id: true,
            name: true,
            branch: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!current) return null;
    if (!["COUNTING", "RECOUNT_REQUIRED"].includes(current.status)) {
      throw {
        status: 409,
        code: "STOCKTAKING_CANNOT_SUBMIT",
        message: "Phiếu kiểm kê không còn ở bước cho phép gửi duyệt",
      };
    }

    const [incompleteItems, discrepancyItems] = await Promise.all([
      tx.stocktakingItem.count({
        where: {
          stocktakingId: current.id,
          status: { in: ["UNCHECKED", "RECOUNT_REQUIRED"] },
        },
      }),
      tx.stocktakingItem.count({
        where: { stocktakingId: current.id, status: "DISCREPANCY" },
      }),
    ]);
    if (incompleteItems > 0) {
      throw {
        status: 409,
        code: "STOCKTAKING_INCOMPLETE",
        message: `Còn ${incompleteItems} mặt hàng chưa kiểm đếm xong`,
      };
    }

    const nextStatus = discrepancyItems > 0 ? "SUBMITTED" : "POSTED";
    const now = new Date();
    const changed = await tx.stocktaking.updateMany({
      where: { id: current.id, version: current.version, status: current.status },
      data: {
        status: nextStatus,
        version: { increment: 1 },
        submittedAt: current.submittedAt || now,
        ...(nextStatus === "POSTED"
          ? { postedBy: Number(actorId), postedAt: now }
          : {}),
      },
    });
    if (changed.count !== 1) {
      throw {
        status: 409,
        code: "STOCKTAKING_VERSION_CONFLICT",
        message: "Phiếu kiểm kê vừa được người khác cập nhật",
      };
    }

    if (nextStatus === "POSTED") {
      await createShortageFromAdjustedItems(tx, current, actorId);
      await notifyUsers(tx, [{ id: current.createdBy }], {
        title: `${stocktakingCode(current.id)} đã hoàn tất`,
        message: "Toàn bộ kết quả kiểm kê đã được ghi nhận.",
        entityType: "STOCKTAKING",
        entityId: current.id,
        actionUrl: `/staff/warehouse-staff?section=stocktake&view=list&stocktakingId=${current.id}`,
      });
    } else {
      const notification = {
        title: `${stocktakingCode(current.id)} chờ xử lý chênh lệch`,
        message: `${current.warehouse.name} có ${discrepancyItems} mặt hàng chênh lệch cần xét duyệt.`,
        entityType: "STOCKTAKING",
        entityId: current.id,
      };
      await notifyRole(tx, {
        ...notification,
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: current.warehouse.branch.id,
        actionUrl: `/admin/supervisor?section=approvals&view=warehouse-approvals&subview=stocktake&stocktakingId=${current.id}`,
      });
      await notifyRole(tx, {
        ...notification,
        roleName: ROLES.OPERATIONS_MANAGER,
        actionUrl: `/admin/operations?section=approvals&view=stocktake&stocktakingId=${current.id}`,
      });
    }

    return getStocktakingById({ client: tx, id: current.id, branchIds });
  }, OPERATIONAL_TRANSACTION_OPTIONS);
}

async function startLegacyStocktaking({ id, branchIds }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.stocktaking.findFirst({
      where: scopeWhere(id, branchIds),
      select: { id: true, status: true, version: true },
    });
    if (!current) return null;
    if (current.status !== "DRAFT") {
      throw {
        status: 409,
        code: "STOCKTAKING_ALREADY_STARTED",
        message: "Phiếu kiểm kê đã bắt đầu hoặc đã được gửi duyệt",
      };
    }
    const changed = await tx.stocktaking.updateMany({
      where: { id: current.id, status: "DRAFT", version: current.version },
      data: { status: "COUNTING", version: { increment: 1 } },
    });
    if (changed.count !== 1) {
      throw {
        status: 409,
        code: "STOCKTAKING_VERSION_CONFLICT",
        message: "Phiếu kiểm kê vừa được người khác cập nhật",
      };
    }
    return getStocktakingById({ client: tx, id: current.id, branchIds });
  }, OPERATIONAL_TRANSACTION_OPTIONS);
}

async function cancelStocktaking({ id, branchIds, actorId, note }) {
  const reason = String(note || "").trim();
  if (reason.length < 3) {
    throw {
      status: 400,
      code: "STOCKTAKING_CANCEL_REASON_REQUIRED",
      message: "Vui lòng nhập lý do hủy phiếu kiểm kê ít nhất 3 ký tự",
    };
  }

  return prisma.$transaction(async (tx) => {
    const current = await tx.stocktaking.findFirst({
      where: scopeWhere(id, branchIds),
      select: {
        id: true,
        status: true,
        version: true,
        note: true,
        createdBy: true,
      },
    });
    if (!current) return null;
    if (!["DRAFT", "COUNTING", "RECOUNT_REQUIRED"].includes(current.status)) {
      throw {
        status: 409,
        code: "STOCKTAKING_CANNOT_CANCEL",
        message: "Chỉ có thể hủy phiếu đang ở bản nháp, đang kiểm kê hoặc cần đếm lại",
      };
    }

    const cancellationNote = `Lý do hủy: ${reason}`;
    const changed = await tx.stocktaking.updateMany({
      where: {
        id: current.id,
        status: current.status,
        version: current.version,
      },
      data: {
        status: "REJECTED",
        note: current.note
          ? `${current.note}\n${cancellationNote}`
          : cancellationNote,
        reviewedBy: Number(actorId),
        reviewedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (changed.count !== 1) {
      throw {
        status: 409,
        code: "STOCKTAKING_VERSION_CONFLICT",
        message: "Phiếu kiểm kê vừa được người khác cập nhật",
      };
    }

    if (Number(current.createdBy) !== Number(actorId)) {
      await notifyUsers(tx, [{ id: current.createdBy }], {
        title: `${stocktakingCode(current.id)} đã được hủy`,
        message: reason,
        entityType: "STOCKTAKING",
        entityId: current.id,
        actionUrl: `/staff/warehouse-staff?section=stocktake&view=list&stocktakingId=${current.id}`,
      });
    }
    return getStocktakingById({ client: tx, id: current.id, branchIds });
  }, OPERATIONAL_TRANSACTION_OPTIONS);
}

async function reviewStocktakingItem({
  id,
  branchIds,
  actorId,
  itemId,
  decision,
  note,
  version,
}) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.stocktaking.findFirst({
      where: scopeWhere(id, branchIds),
      select: {
        id: true,
        status: true,
        version: true,
        createdBy: true,
        warehouse: {
          select: {
            id: true,
            name: true,
            branch: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!current) return null;
    if (!["SUBMITTED", "STORE_REVIEWING"].includes(current.status)) {
      throw {
        status: 409,
        code: "STOCKTAKING_NOT_REVIEWABLE",
        message: "Phiếu kiểm kê không ở bước xét duyệt chênh lệch",
      };
    }

    const item = await tx.stocktakingItem.findFirst({
      where: { id: Number(itemId), stocktakingId: current.id },
      select: STOCKTAKING_ITEM_SELECT,
    });
    if (!item) {
      throw {
        status: 404,
        code: "STOCKTAKING_ITEM_NOT_FOUND",
        message: "Không tìm thấy mặt hàng kiểm kê",
      };
    }
    if (item.status !== "DISCREPANCY") {
      throw {
        status: 409,
        code: "STOCKTAKING_ITEM_ALREADY_REVIEWED",
        message: "Chênh lệch này đã được xử lý",
      };
    }
    if (Number(version) !== Number(item.version)) {
      throw {
        status: 409,
        code: "STOCKTAKING_ITEM_VERSION_CONFLICT",
        message: "Mặt hàng vừa được người khác cập nhật",
      };
    }

    const moveToRecount = async (reviewNote, inventoryChanged = false) => {
      const now = new Date();
      const itemChanged = await tx.stocktakingItem.updateMany({
        where: { id: item.id, version: item.version, status: "DISCREPANCY" },
        data: {
          status: "RECOUNT_REQUIRED",
          reviewedBy: Number(actorId),
          reviewedAt: now,
          reviewNote,
          version: { increment: 1 },
        },
      });
      const ticketChanged = await tx.stocktaking.updateMany({
        where: {
          id: current.id,
          version: current.version,
          status: current.status,
        },
        data: {
          status: await tx.stocktakingItem.count({
            where: { stocktakingId: current.id, status: "DISCREPANCY" },
          }) > 0 ? "STORE_REVIEWING" : "RECOUNT_REQUIRED",
          reviewedBy: Number(actorId),
          reviewedAt: now,
          version: { increment: 1 },
        },
      });
      if (itemChanged.count !== 1 || ticketChanged.count !== 1) {
        throw {
          status: 409,
          code: "STOCKTAKING_VERSION_CONFLICT",
          message: "Phiếu kiểm kê vừa được người khác cập nhật",
        };
      }
      await notifyUsers(tx, [{ id: current.createdBy }], {
        title: `${stocktakingCode(current.id)} cần đếm lại`,
        message: inventoryChanged
          ? `${item.product.name}: tồn kho đã thay đổi trong lúc xét duyệt, vui lòng đếm lại.`
          : `${item.product.name}: người duyệt yêu cầu kiểm đếm lại.`,
        entityType: "STOCKTAKING",
        entityId: current.id,
        actionUrl: `/staff/warehouse-staff?section=stocktake&view=list&stocktakingId=${current.id}`,
      });
      return {
        id: current.id,
        stocktaking: await getStocktakingById({
          client: tx,
          id: current.id,
          branchIds,
        }),
        item: await tx.stocktakingItem.findUnique({
          where: { id: item.id },
          select: STOCKTAKING_ITEM_SELECT,
        }),
        previousItem: item,
        inventoryChanged,
        completed: false,
      };
    };

    if (decision === "RECOUNT") return moveToRecount(note, false);

    const inventory = await tx.inventory.findUnique({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: current.warehouse.id,
          productId: item.productId,
        },
      },
      select: { id: true, availableQuantity: true, updatedAt: true },
    });
    const snapshotTime = new Date(item.inventoryUpdatedAtSnapshot).getTime();
    const inventoryChanged = !inventory
      || Number(inventory.availableQuantity) !== Number(item.systemQuantity)
      || inventory.updatedAt.getTime() !== snapshotTime;
    if (inventoryChanged) {
      return moveToRecount(
        `${note}\nTồn kho thay đổi sau thời điểm bắt đầu kiểm kê.`,
        true,
      );
    }

    const difference = Number(item.difference);
    const inventoryUpdate = await tx.inventory.updateMany({
      where: {
        id: inventory.id,
        availableQuantity: Number(item.systemQuantity),
        updatedAt: item.inventoryUpdatedAtSnapshot,
      },
      data: { availableQuantity: { increment: difference } },
    });
    if (inventoryUpdate.count !== 1) {
      return moveToRecount(
        `${note}\nTồn kho vừa thay đổi khi xác nhận chênh lệch.`,
        true,
      );
    }

    await tx.inventoryTransaction.create({
      data: {
        warehouseId: current.warehouse.id,
        productId: item.productId,
        type: "STOCKTAKE_ADJUSTMENT",
        quantity: Math.abs(difference),
        stocktakingId: current.id,
        createdBy: Number(actorId),
      },
    });
    const itemChanged = await tx.stocktakingItem.updateMany({
      where: { id: item.id, version: item.version, status: "DISCREPANCY" },
      data: {
        status: "ADJUSTED",
        reviewedBy: Number(actorId),
        reviewedAt: new Date(),
        reviewNote: note,
        version: { increment: 1 },
      },
    });
    if (itemChanged.count !== 1) {
      throw {
        status: 409,
        code: "STOCKTAKING_ITEM_VERSION_CONFLICT",
        message: "Mặt hàng vừa được người khác cập nhật",
      };
    }

    const [pendingReviewItems, recountItems] = await Promise.all([
      tx.stocktakingItem.count({
        where: { stocktakingId: current.id, status: "DISCREPANCY" },
      }),
      tx.stocktakingItem.count({
        where: { stocktakingId: current.id, status: "RECOUNT_REQUIRED" },
      }),
    ]);
    const completed = pendingReviewItems === 0 && recountItems === 0;
    const nextStatus = pendingReviewItems > 0
      ? "STORE_REVIEWING"
      : recountItems > 0
        ? "RECOUNT_REQUIRED"
        : "POSTED";
    const now = new Date();
    const ticketChanged = await tx.stocktaking.updateMany({
      where: {
        id: current.id,
        version: current.version,
        status: current.status,
      },
      data: {
        status: nextStatus,
        reviewedBy: Number(actorId),
        reviewedAt: now,
        ...(completed
          ? {
              confirmedBy: Number(actorId),
              confirmedAt: now,
              postedBy: Number(actorId),
              postedAt: now,
            }
          : {}),
        version: { increment: 1 },
      },
    });
    if (ticketChanged.count !== 1) {
      throw {
        status: 409,
        code: "STOCKTAKING_VERSION_CONFLICT",
        message: "Phiếu kiểm kê vừa được người khác cập nhật",
      };
    }

    if (completed) {
      await createShortageFromAdjustedItems(tx, current, actorId);
      await notifyUsers(tx, [{ id: current.createdBy }], {
        title: `${stocktakingCode(current.id)} đã hoàn tất`,
        message: "Tất cả chênh lệch đã được xác nhận và tồn kho đã cập nhật.",
        entityType: "STOCKTAKING",
        entityId: current.id,
        actionUrl: `/staff/warehouse-staff?section=stocktake&view=list&stocktakingId=${current.id}`,
      });
    }

    return {
      id: current.id,
      stocktaking: await getStocktakingById({
        client: tx,
        id: current.id,
        branchIds,
      }),
      item: await tx.stocktakingItem.findUnique({
        where: { id: item.id },
        select: STOCKTAKING_ITEM_SELECT,
      }),
      previousItem: item,
      inventoryChanged: false,
      completed,
    };
  }, OPERATIONAL_TRANSACTION_OPTIONS);
}

export {
  cancelStocktaking,
  createStocktaking,
  getStocktakingById,
  listStocktakingItems,
  listStocktakings,
  reviewStocktakingItem,
  saveStocktakingItems,
  startLegacyStocktaking,
  submitStocktaking,
};
