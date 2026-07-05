import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";

function decimalToNumber(value) {
  return value == null ? 0 : Number(value);
}

const customerWithPhoneSelect = {
  id: true,
  fullName: true,
  email: true,
  profiles: {
    select: { id: true, phone: true },
    orderBy: { isDefault: "desc" },
    take: 1,
  },
};

function normalizeCustomerPhone(record) {
  if (!record?.customer) return record;
  const { profiles = [], ...customer } = record.customer;
  return {
    ...record,
    customer: { ...customer, phone: profiles[0]?.phone || null },
  };
}

const POS_NOTE_META_PREFIX = "[RBK_META]";

function encodePosOrderNote(note, meta = {}) {
  const normalizedMeta = Object.fromEntries(
    Object.entries(meta).filter(([, value]) => value !== undefined && value !== null && value !== ""),
  );
  const noteBody = String(note || "").trim();
  if (!Object.keys(normalizedMeta).length) return noteBody || null;
  return `${POS_NOTE_META_PREFIX}${JSON.stringify(normalizedMeta)}\n${noteBody}`.trim();
}

function decodePosOrderNote(rawNote) {
  const content = String(rawNote || "");
  if (!content.startsWith(POS_NOTE_META_PREFIX)) {
    return {
      note: rawNote || null,
      meta: {},
    };
  }

  const newlineIndex = content.indexOf("\n");
  const metaJson = newlineIndex === -1
    ? content.slice(POS_NOTE_META_PREFIX.length)
    : content.slice(POS_NOTE_META_PREFIX.length, newlineIndex);

  let meta = {};
  try {
    meta = JSON.parse(metaJson || "{}");
  } catch {
    meta = {};
  }

  const note = newlineIndex === -1 ? "" : content.slice(newlineIndex + 1).trim();
  return { note: note || null, meta };
}

function normalizePosOrder(order) {
  if (!order) return order;
  const { note, meta } = decodePosOrderNote(order.note);
  return {
    ...order,
    note,
    pricing: {
      subtotal: decimalToNumber(meta.subtotal ?? order.totalAmount),
      discountCode: meta.discountCode || null,
      discountType: meta.discountType || null,
      discountValue: decimalToNumber(meta.discountValue || 0),
      discountAmount: decimalToNumber(meta.discountAmount || 0),
      totalAmount: decimalToNumber(order.totalAmount),
    },
  };
}

const BRANCH_SCOPED_NOTIFICATION_ROLES = new Set([
  ROLES.POS_STAFF,
  ROLES.CUSTOMER_SERVICE_STAFF,
  ROLES.WAREHOUSE_STAFF,
  ROLES.TECHNICAL_STAFF,
  ROLES.STORE_SUPERVISOR,
]);

async function notifyUsers(tx, users, { title, message }) {
  const userIds = [...new Set((users || []).map((user) => Number(user.id)).filter(Boolean))];
  if (!userIds.length) return;

  await tx.notification.createMany({
    data: userIds.map((userId) => ({ userId, title, message })),
  });
}

async function notifyRole(tx, { roleName, branchId, title, message }) {
  const users = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: roleName },
      ...(branchId && BRANCH_SCOPED_NOTIFICATION_ROLES.has(roleName)
        ? { branchStaffs: { some: { branchId: Number(branchId) } } }
        : {}),
    },
    select: { id: true },
  });

  await notifyUsers(tx, users, { title, message });
}

async function assertBranchInventoryAvailable(tx, branchId, items) {
  for (const item of items) {
    const inventory = await tx.inventory.aggregate({
      where: {
        warehouse: { branchId: Number(branchId) },
        productId: Number(item.productId),
      },
      _sum: { availableQuantity: true },
    });
    const availableQuantity = inventory._sum.availableQuantity || 0;
    if (availableQuantity < Number(item.quantity)) {
      throw {
        status: 400,
        message: "Insufficient branch inventory",
        code: "INSUFFICIENT_INVENTORY",
      };
    }
  }
}

async function consumeBranchInventory(tx, { branchId, item, type, actorId, posOrderId, onlineOrderId }) {
  let remaining = Number(item.quantity);
  const inventories = await tx.inventory.findMany({
    where: {
      warehouse: { branchId: Number(branchId) },
      productId: Number(item.productId),
      availableQuantity: { gt: 0 },
    },
    select: { id: true, warehouseId: true, availableQuantity: true },
    orderBy: { availableQuantity: "desc" },
  });

  for (const inventory of inventories) {
    if (remaining <= 0) break;
    const quantity = Math.min(remaining, inventory.availableQuantity);
    await tx.inventory.update({
      where: { id: inventory.id },
      data: { availableQuantity: { decrement: quantity } },
    });
    await tx.inventoryTransaction.create({
      data: {
        warehouseId: inventory.warehouseId,
        productId: Number(item.productId),
        type,
        quantity,
        posOrderId,
        onlineOrderId,
        createdBy: Number(actorId),
      },
    });
    remaining -= quantity;
  }

  if (remaining > 0) {
    throw {
      status: 400,
      message: "Insufficient branch inventory",
      code: "INSUFFICIENT_INVENTORY",
    };
  }
}

async function findUserScope(userId) {
  return prisma.user.findUnique({
    where: { id: Number(userId) },
    select: {
      id: true,
      role: { select: { name: true } },
      branchStaffs: { select: { branchId: true } },
      managedBranches: { select: { id: true } },
    },
  });
}

async function listBranchesByScope({ branchIds }) {
  const where = branchIds ? { id: { in: branchIds } } : {};

  return prisma.branch.findMany({
    where,
    select: {
      id: true,
      name: true,
      city: true,
      district: true,
      status: true,
      manager: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
      warehouses: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });
}

async function listWarehousesByScope({ branchIds }) {
  const where = branchIds ? { branchId: { in: branchIds } } : {};

  return prisma.warehouse.findMany({
    where,
    select: {
      id: true,
      name: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
    },
    orderBy: [{ branchId: "asc" }, { name: "asc" }],
  });
}

async function getOverview({ branchIds }) {
  const inventoryWhere = branchIds ? { warehouse: { branchId: { in: branchIds } } } : {};
  const transferWhere = branchIds
    ? {
        OR: [
          { fromWarehouse: { branchId: { in: branchIds } } },
          { toWarehouse: { branchId: { in: branchIds } } },
        ],
      }
    : {};
  const shiftWhere = branchIds ? { branchId: { in: branchIds } } : {};
  const posOrderWhere = branchIds ? { branchId: { in: branchIds } } : {};
  const faultyWhere = branchIds ? { warehouse: { branchId: { in: branchIds } } } : {};
  const orderWhere = branchIds ? { branchId: { in: branchIds } } : {};

  const [
    branchCount,
    inventoryAgg,
    pendingTransfers,
    stocktakingDrafts,
    openShifts,
    posRevenue,
    onlineRevenue,
    pendingFaulty,
    pendingOrders,
  ] = await Promise.all([
    prisma.branch.count({ where: branchIds ? { id: { in: branchIds } } : {} }),
    prisma.inventory.aggregate({
      where: inventoryWhere,
      _sum: { availableQuantity: true, faultyQuantity: true },
      _count: { _all: true },
    }),
    prisma.transferRequest.count({ where: { ...transferWhere, status: "PENDING" } }),
    prisma.stocktaking.count({ where: { ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}), status: "DRAFT" } }),
    prisma.shift.count({ where: { ...shiftWhere, status: "OPEN" } }),
    prisma.posOrder.aggregate({
      where: { ...posOrderWhere, status: { in: ["PAID", "COMPLETED"] } },
      _sum: { totalAmount: true },
    }),
    prisma.order.aggregate({
      where: { ...orderWhere, status: { not: "CANCELLED" } },
      _sum: { totalAmount: true },
    }),
    prisma.faultyProduct.count({ where: { ...faultyWhere, status: { in: ["PENDING", "REPAIRING", "WARRANTY"] } } }),
    prisma.order.count({ where: { ...orderWhere, status: { in: ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING"] } } }),
  ]);

  return {
    branchCount,
    inventorySkuCount: inventoryAgg._count._all,
    availableUnits: inventoryAgg._sum.availableQuantity || 0,
    faultyUnits: inventoryAgg._sum.faultyQuantity || 0,
    pendingTransfers,
    stocktakingDrafts,
    openShifts,
    posRevenue: decimalToNumber(posRevenue._sum.totalAmount),
    onlineRevenue: decimalToNumber(onlineRevenue._sum.totalAmount),
    pendingFaulty,
    pendingOrders,
  };
}

async function listInventory({ branchIds, warehouseId, search }) {
  return prisma.inventory.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(warehouseId ? { warehouseId: Number(warehouseId) } : {}),
      ...(search
        ? {
            OR: [
              { product: { name: { contains: search, mode: "insensitive" } } },
              { product: { sku: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      availableQuantity: true,
      faultyQuantity: true,
      updatedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true, thumbnail: true, pricePos: true, priceOnline: true } },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 120,
  });
}

async function listTransfers({ branchIds, status }) {
  return prisma.transferRequest.findMany({
    where: {
      ...(branchIds
        ? {
            OR: [
              { fromWarehouse: { branchId: { in: branchIds } } },
              { toWarehouse: { branchId: { in: branchIds } } },
            ],
          }
        : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      completedAt: true,
      fromWarehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      toWarehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      requester: { select: { id: true, fullName: true, email: true } },
      approver: { select: { id: true, fullName: true } },
      receiver: { select: { id: true, fullName: true } },
      items: {
        select: {
          id: true,
          quantity: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function createTransferRequest({ requestedBy, fromWarehouseId, toWarehouseId, note, items }) {
  return prisma.$transaction(async (tx) => {
    const created = await tx.transferRequest.create({
      data: {
        fromWarehouseId: Number(fromWarehouseId),
        toWarehouseId: Number(toWarehouseId),
        requestedBy: Number(requestedBy),
        note: note || null,
        items: {
          create: items.map((item) => ({
            productId: Number(item.productId),
            quantity: Number(item.quantity),
          })),
        },
      },
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        fromWarehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        toWarehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        requester: { select: { id: true, fullName: true, email: true } },
        items: {
          select: {
            id: true,
            quantity: true,
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
    });

    await notifyRole(tx, {
      roleName: ROLES.STORE_SUPERVISOR,
      branchId: created.fromWarehouse.branch.id,
      title: `Yêu cầu bổ sung/chuyển hàng #${created.id}`,
      message: `${created.requester?.fullName || "Warehouse"} gửi yêu cầu từ ${created.fromWarehouse.branch.name}. Cần supervisor duyệt trước khi ops xử lý.`,
    });

    return created;
  });
}

async function listInventoryTransactions({ branchIds, warehouseId, search, type }) {
  return prisma.inventoryTransaction.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(warehouseId ? { warehouseId: Number(warehouseId) } : {}),
      ...(type ? { type } : {}),
      ...(search
        ? {
            OR: [
              { product: { name: { contains: search, mode: "insensitive" } } },
              { product: { sku: { contains: search, mode: "insensitive" } } },
              { warehouse: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      type: true,
      quantity: true,
      createdAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true } },
      creator: { select: { id: true, fullName: true } },
      importReceiptId: true,
      transferRequestId: true,
      posOrderId: true,
      onlineOrderId: true,
      faultyProductId: true,
      stocktakingId: true,
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });
}

async function updateTransferRequestStatus(id, { status, actorId }) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.transferRequest.findUnique({
      where: { id: Number(id) },
      include: {
        items: true,
        fromWarehouse: { include: { branch: true } },
        toWarehouse: { include: { branch: true } },
      },
    });

    if (!request) return null;

    const data = { status };
    if (status === "APPROVED") data.approvedBy = Number(actorId);
    if (status === "COMPLETED") {
      data.receivedBy = Number(actorId);
      data.receivedAt = new Date();
      data.completedAt = new Date();
    }

    const updated = await tx.transferRequest.update({
      where: { id: Number(id) },
      data,
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        completedAt: true,
        fromWarehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        toWarehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        requester: { select: { id: true, fullName: true, email: true } },
        approver: { select: { id: true, fullName: true } },
        receiver: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, product: { select: { id: true, name: true, sku: true } } } },
      },
    });

    if (status === "COMPLETED" && request.status !== "COMPLETED") {
      for (const item of request.items) {
        await tx.inventory.update({
          where: {
            uq_inventories_wh_prod: {
              warehouseId: request.fromWarehouseId,
              productId: item.productId,
            },
          },
          data: { availableQuantity: { decrement: item.quantity } },
        });
        await tx.inventory.upsert({
          where: {
            uq_inventories_wh_prod: {
              warehouseId: request.toWarehouseId,
              productId: item.productId,
            },
          },
          update: { availableQuantity: { increment: item.quantity } },
          create: {
            warehouseId: request.toWarehouseId,
            productId: item.productId,
            availableQuantity: item.quantity,
          },
        });
        await tx.inventoryTransaction.createMany({
          data: [
            {
              warehouseId: request.fromWarehouseId,
              productId: item.productId,
              type: "TRANSFER_OUT",
              quantity: item.quantity,
              transferRequestId: request.id,
              createdBy: Number(actorId),
            },
            {
              warehouseId: request.toWarehouseId,
              productId: item.productId,
              type: "TRANSFER_IN",
              quantity: item.quantity,
              transferRequestId: request.id,
              createdBy: Number(actorId),
            },
          ],
        });
      }
    }

    if (status === "APPROVED") {
      await notifyRole(tx, {
        roleName: ROLES.OPERATIONS_MANAGER,
        title: `Supervisor đã duyệt transfer #${request.id}`,
        message: `Yêu cầu từ ${request.fromWarehouse.branch.name} đến ${request.toWarehouse.branch.name} đã được duyệt. Ops cần điều phối hàng hoặc đề xuất nhập hàng nếu thiếu.`,
      });
    }

    if (status === "REJECTED" || status === "CANCELLED") {
      await notifyUsers(tx, [{ id: request.requestedBy }], {
        title: `Transfer #${request.id} đã ${status === "REJECTED" ? "bị từ chối" : "bị hủy"}`,
        message: `Yêu cầu chuyển/bổ sung hàng từ ${request.fromWarehouse.branch.name} không tiếp tục xử lý.`,
      });
    }

    if (status === "COMPLETED") {
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: request.toWarehouse.branchId,
        title: `Transfer #${request.id} đã hoàn tất`,
        message: `Hàng từ ${request.fromWarehouse.branch.name} đã được ghi nhận về ${request.toWarehouse.branch.name}.`,
      });
    }

    return updated;
  });
}

async function listImportReceipts({ branchIds }) {
  return prisma.importReceipt.findMany({
    where: branchIds ? { warehouse: { branchId: { in: branchIds } } } : {},
    select: {
      id: true,
      note: true,
      createdAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      supplier: { select: { id: true, name: true } },
      creator: { select: { id: true, fullName: true } },
      items: { select: { id: true, quantity: true, importPrice: true, product: { select: { id: true, name: true, sku: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function listSuppliers() {
  return prisma.supplier.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
    take: 50,
  });
}

async function createImportReceipt({ warehouseId, supplierId, createdBy, note, items }) {
  return prisma.$transaction(async (tx) => {
    const receipt = await tx.importReceipt.create({
      data: {
        warehouseId: Number(warehouseId),
        supplierId: Number(supplierId),
        createdBy: Number(createdBy),
        note: note || null,
        items: {
          create: items.map((item) => ({
            productId: Number(item.productId),
            quantity: Number(item.quantity),
            importPrice: Number(item.importPrice || 0),
          })),
        },
      },
      include: { items: true },
    });

    for (const item of receipt.items) {
      await tx.inventory.upsert({
        where: {
          uq_inventories_wh_prod: {
            warehouseId: receipt.warehouseId,
            productId: item.productId,
          },
        },
        update: { availableQuantity: { increment: item.quantity } },
        create: {
          warehouseId: receipt.warehouseId,
          productId: item.productId,
          availableQuantity: item.quantity,
        },
      });
      await tx.inventoryTransaction.create({
        data: {
          warehouseId: receipt.warehouseId,
          productId: item.productId,
          type: "GOODS_RECEIPT",
          quantity: item.quantity,
          importReceiptId: receipt.id,
          createdBy: Number(createdBy),
        },
      });
    }

    return tx.importReceipt.findUnique({
      where: { id: receipt.id },
      select: {
        id: true,
        note: true,
        createdAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        supplier: { select: { id: true, name: true } },
        creator: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, importPrice: true, product: { select: { id: true, name: true, sku: true } } } },
      },
    });
  });
}

async function listStocktakings({ branchIds, status }) {
  return prisma.stocktaking.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      confirmedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      creator: { select: { id: true, fullName: true } },
      confirmer: { select: { id: true, fullName: true } },
      items: {
        select: {
          id: true,
          systemQuantity: true,
          actualQuantity: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function createStocktaking({ warehouseId, createdBy, note, items }) {
  return prisma.$transaction(async (tx) => {
    const normalizedItems = [];

    for (const item of items) {
      const productId = Number(item.productId);
      const inventory = await tx.inventory.findUnique({
        where: {
          uq_inventories_wh_prod: {
            warehouseId: Number(warehouseId),
            productId,
          },
        },
        select: {
          availableQuantity: true,
        },
      });

      normalizedItems.push({
        productId,
        systemQuantity: Number(inventory?.availableQuantity || 0),
        actualQuantity: Number(item.actualQuantity || 0),
      });
    }

    return tx.stocktaking.create({
      data: {
        warehouseId: Number(warehouseId),
        createdBy: Number(createdBy),
        note: note || null,
        items: {
          create: normalizedItems,
        },
      },
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        confirmedAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        creator: { select: { id: true, fullName: true } },
        confirmer: { select: { id: true, fullName: true } },
        items: {
          select: {
            id: true,
            systemQuantity: true,
            actualQuantity: true,
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
    });
  });
}

async function listFaultyProducts({ branchIds, status }) {
  return prisma.faultyProduct.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      quantity: true,
      reason: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true, thumbnail: true } },
      reporter: { select: { id: true, fullName: true } },
      resolver: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function updateFaultyProductStatus(id, { status, resolvedBy }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.faultyProduct.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        status: true,
        reportedBy: true,
        warehouse: { select: { branch: { select: { id: true, name: true } } } },
        product: { select: { name: true } },
      },
    });

    if (!current) return null;

    const updated = await tx.faultyProduct.update({
      where: { id: Number(id) },
      data: {
        status,
        resolvedBy: status === "RESOLVED" ? Number(resolvedBy) : null,
        resolvedAt: status === "RESOLVED" ? new Date() : null,
      },
      select: {
        id: true,
        quantity: true,
        reason: true,
        status: true,
        createdAt: true,
        resolvedAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        product: { select: { id: true, name: true, sku: true, thumbnail: true } },
        reporter: { select: { id: true, fullName: true } },
        resolver: { select: { id: true, fullName: true } },
      },
    });

    if (status === "WARRANTY") {
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: current.warehouse.branch.id,
        title: `Hàng lỗi cần duyệt #${current.id}`,
        message: `Tech đánh giá ${current.product?.name || "sản phẩm"} có khả năng lỗi nhà cung cấp tại ${current.warehouse.branch.name}. Supervisor cần xem và chuyển Ops nếu cần.`,
      });
    }

    if (status === "DISPOSAL" || status === "DESTROYED") {
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: current.warehouse.branch.id,
        title: `Hàng lỗi cần quyết định #${current.id}`,
        message: `${current.product?.name || "Sản phẩm"} được đề xuất ${status}. Supervisor cần kiểm tra trước khi đóng xử lý.`,
      });
    }

    if (status === "RESOLVED") {
      await notifyUsers(tx, [{ id: current.reportedBy }], {
        title: `Hàng lỗi #${current.id} đã xử lý xong`,
        message: `${current.product?.name || "Sản phẩm"} đã được cập nhật trạng thái hoàn tất.`,
      });
    }

    return updated;
  });
}

async function updateStocktakingStatus(id, { status, actorId, note, items = [] }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.stocktaking.findUnique({
      where: { id: Number(id) },
      include: {
        warehouse: { include: { branch: true } },
        items: true,
      },
    });

    if (!current) return null;

    if (items.length) {
      for (const item of items) {
        await tx.stocktakingItem.updateMany({
          where: {
            stocktakingId: current.id,
            productId: Number(item.productId),
          },
          data: {
            actualQuantity: Number(item.actualQuantity),
          },
        });
      }
    }

    const updated = await tx.stocktaking.update({
      where: { id: current.id },
      data: {
        status,
        note: note !== undefined ? note || null : undefined,
        confirmedBy: status === "CONFIRMED" ? Number(actorId) : current.confirmedBy,
        confirmedAt: status === "CONFIRMED" ? new Date() : current.confirmedAt,
      },
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        confirmedAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        creator: { select: { id: true, fullName: true } },
        confirmer: { select: { id: true, fullName: true } },
        items: {
          select: {
            id: true,
            systemQuantity: true,
            actualQuantity: true,
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
    });

    if (status === "SUBMITTED") {
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: current.warehouse.branchId,
        title: `Báo cáo kiểm kê #${current.id}`,
        message: `Warehouse đã gửi báo cáo kiểm kê từ ${current.warehouse.name}. Supervisor vui lòng xem chênh lệch tồn kho.`,
      });
    }

    if (status === "CONFIRMED") {
      for (const item of updated.items) {
        const delta = Number(item.actualQuantity) - Number(item.systemQuantity);
        if (!delta) continue;

        await tx.inventory.upsert({
          where: {
            uq_inventories_wh_prod: {
              warehouseId: current.warehouseId,
              productId: item.product.id,
            },
          },
          update: {
            availableQuantity: Number(item.actualQuantity),
          },
          create: {
            warehouseId: current.warehouseId,
            productId: item.product.id,
            availableQuantity: Number(item.actualQuantity),
          },
        });

        await tx.inventoryTransaction.create({
          data: {
            warehouseId: current.warehouseId,
            productId: item.product.id,
            type: "STOCKTAKE_ADJUSTMENT",
            quantity: Math.abs(delta),
            stocktakingId: current.id,
            createdBy: Number(actorId),
          },
        });
      }
    }

    return updated;
  });
}

async function createFaultyProduct({ warehouseId, productId, reportedBy, quantity, reason }) {
  return prisma.$transaction(async (tx) => {
    const faulty = await tx.faultyProduct.create({
      data: {
        warehouseId: Number(warehouseId),
        productId: Number(productId),
        reportedBy: Number(reportedBy),
        quantity: Number(quantity),
        reason,
      },
    });

    await tx.inventory.upsert({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: Number(warehouseId),
          productId: Number(productId),
        },
      },
      update: {
        availableQuantity: { decrement: Number(quantity) },
        faultyQuantity: { increment: Number(quantity) },
      },
      create: {
        warehouseId: Number(warehouseId),
        productId: Number(productId),
        availableQuantity: 0,
        faultyQuantity: Number(quantity),
      },
    });

    await tx.inventoryTransaction.create({
      data: {
        warehouseId: Number(warehouseId),
        productId: Number(productId),
        type: "FAULTY_QUARANTINE",
        quantity: Number(quantity),
        faultyProductId: faulty.id,
        createdBy: Number(reportedBy),
      },
    });

    const created = await tx.faultyProduct.findUnique({
      where: { id: faulty.id },
      select: {
        id: true,
        quantity: true,
        reason: true,
        status: true,
        createdAt: true,
        resolvedAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        product: { select: { id: true, name: true, sku: true, thumbnail: true } },
        reporter: { select: { id: true, fullName: true } },
        resolver: { select: { id: true, fullName: true } },
      },
    });

    await notifyRole(tx, {
      roleName: ROLES.TECHNICAL_STAFF,
      branchId: created.warehouse.branch.id,
      title: `Báo cáo hàng lỗi #${created.id}`,
      message: `${created.reporter?.fullName || "Nhân viên"} báo lỗi ${created.product?.name || "sản phẩm"}. Tech cần đánh giá lỗi người dùng hay nhà cung cấp.`,
    });

    return created;
  });
}

async function listShifts({ branchIds, status }) {
  return prisma.shift.findMany({
    where: {
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      name: true,
      status: true,
      startTime: true,
      endTime: true,
      closedAt: true,
      totalRevenue: true,
      branch: { select: { id: true, name: true } },
      opener: { select: { id: true, fullName: true } },
      closer: { select: { id: true, fullName: true } },
      shiftStaffs: {
        select: {
          id: true,
          staff: { select: { id: true, fullName: true } },
        },
      },
    },
    orderBy: { startTime: "desc" },
    take: 80,
  });
}

async function openShift({ branchId, name, openedBy }) {
  return prisma.shift.create({
    data: {
      branchId: Number(branchId),
      name,
      startTime: new Date(),
      openedBy: Number(openedBy),
    },
    select: {
      id: true,
      name: true,
      status: true,
      startTime: true,
      branch: { select: { id: true, name: true } },
      opener: { select: { id: true, fullName: true } },
    },
  });
}

async function closeShift(id, { closedBy }) {
  return prisma.shift.update({
    where: { id: Number(id) },
    data: {
      status: "CLOSED",
      endTime: new Date(),
      closedAt: new Date(),
      closedBy: Number(closedBy),
    },
    select: {
      id: true,
      name: true,
      status: true,
      startTime: true,
      endTime: true,
      closedAt: true,
      branch: { select: { id: true, name: true } },
      opener: { select: { id: true, fullName: true } },
      closer: { select: { id: true, fullName: true } },
    },
  });
}

async function listPosOrders({ branchIds, status }) {
  const orders = await prisma.posOrder.findMany({
    where: {
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      totalAmount: true,
      paymentMethod: true,
      status: true,
      note: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      staff: { select: { id: true, fullName: true } },
      shift: { select: { id: true, name: true, status: true } },
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  return orders.map(normalizePosOrder);
}

async function createPosSale({ branchId, shiftId, staffId, paymentMethod, note, items, markAsPaid = true, discountCode, discountType, discountValue }) {
  return prisma.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: { id: { in: items.map((item) => Number(item.productId)) } },
      select: { id: true, pricePos: true },
    });
    const priceMap = new Map(products.map((product) => [product.id, decimalToNumber(product.pricePos)]));
    const orderItems = items.map((item) => ({
      productId: Number(item.productId),
      quantity: Number(item.quantity),
      price: Number(item.price ?? priceMap.get(Number(item.productId)) ?? 0),
    }));
    await assertBranchInventoryAvailable(tx, branchId, orderItems);
    const subtotal = orderItems.reduce((sum, item) => sum + item.quantity * item.price, 0);
    const normalizedDiscountValue = Number(discountValue || 0);
    const discountAmount = discountType === "PERCENT"
      ? Math.min(subtotal, subtotal * normalizedDiscountValue / 100)
      : Math.min(subtotal, normalizedDiscountValue);
    const totalAmount = Math.max(0, subtotal - discountAmount);

    const order = await tx.posOrder.create({
      data: {
        branchId: Number(branchId),
        staffId: Number(staffId),
        shiftId: Number(shiftId),
        paymentMethod,
        status: markAsPaid ? "PAID" : "PENDING_PAYMENT",
        totalAmount,
        note: encodePosOrderNote(note, {
          subtotal,
          discountCode,
          discountType,
          discountValue: normalizedDiscountValue || undefined,
          discountAmount,
        }),
        items: { create: orderItems },
        payments: {
          create: {
            method: paymentMethod,
            amount: totalAmount,
            status: markAsPaid ? "SUCCEEDED" : "PENDING",
            paidAt: markAsPaid ? new Date() : null,
          },
        },
      },
      include: { items: true },
    });

    if (markAsPaid) {
      await tx.shift.update({
        where: { id: Number(shiftId) },
        data: { totalRevenue: { increment: totalAmount } },
      });
    }

    await notifyRole(tx, {
      roleName: ROLES.WAREHOUSE_STAFF,
      branchId: Number(branchId),
      title: `POS cần lấy hàng #${order.id}`,
      message: `POS staff đã bán trực tiếp đơn #${order.id}. Warehouse cần xác nhận xuất hàng tại chi nhánh.`,
    });

    const created = await tx.posOrder.findUnique({
      where: { id: order.id },
      select: {
        id: true,
        totalAmount: true,
        paymentMethod: true,
        status: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        staff: { select: { id: true, fullName: true } },
        shift: { select: { id: true, name: true, status: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
        payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
      },
    });

    return normalizePosOrder(created);
  });
}

async function updatePosOrderStatus(id, { status }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        branchId: true,
        shiftId: true,
        totalAmount: true,
        status: true,
      },
    });

    if (!current) return null;

    if (status === "PAID" && current.status !== "PAID") {
      await tx.payment.updateMany({
        where: { posOrderId: Number(id) },
        data: { status: "SUCCEEDED", paidAt: new Date() },
      });
      await tx.shift.update({
        where: { id: current.shiftId },
        data: { totalRevenue: { increment: current.totalAmount } },
      });
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.branchId,
        title: `POS can lay hang #${current.id}`,
        message: `Don POS #${current.id} da duoc thanh toan. Warehouse co the xu ly xuat hang.`,
      });
    }

    if (status === "CANCELLED") {
      await tx.payment.updateMany({
        where: { posOrderId: Number(id) },
        data: { status: "CANCELLED" },
      });
    }

    const updated = await tx.posOrder.update({
      where: { id: Number(id) },
      data: { status },
      select: {
        id: true,
        totalAmount: true,
        paymentMethod: true,
        status: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        staff: { select: { id: true, fullName: true } },
        shift: { select: { id: true, name: true, status: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
        payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
      },
    });

    return normalizePosOrder(updated);
  });
}

async function cancelPosOrder(id, { reason }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      select: { id: true, note: true },
    });
    if (!current) return null;

    const { note, meta } = decodePosOrderNote(current.note);
    await tx.payment.updateMany({
      where: { posOrderId: Number(id) },
      data: { status: "CANCELLED" },
    });

    const updated = await tx.posOrder.update({
      where: { id: Number(id) },
      data: {
        status: "CANCELLED",
        note: encodePosOrderNote(`${note || ""}${note ? "\n" : ""}Cancel reason: ${reason || "Cancelled before payment"}`, meta),
      },
      select: {
        id: true,
        totalAmount: true,
        paymentMethod: true,
        status: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        staff: { select: { id: true, fullName: true } },
        shift: { select: { id: true, name: true, status: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
        payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
      },
    });

    return normalizePosOrder(updated);
  });
}

async function listWarehousePickRequests({ branchIds }) {
  const posWhere = {
    status: "PAID",
    ...(branchIds ? { branchId: { in: branchIds } } : {}),
  };
  const onlineWhere = {
    status: "PREPARING",
    ...(branchIds ? { branchId: { in: branchIds } } : {}),
  };

  const [posOrders, onlineOrders] = await Promise.all([
    prisma.posOrder.findMany({
      where: posWhere,
      select: {
        id: true,
        totalAmount: true,
        paymentMethod: true,
        status: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        staff: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
      },
      orderBy: { createdAt: "asc" },
      take: 80,
    }),
    prisma.order.findMany({
      where: onlineWhere,
      select: {
        id: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingAddress: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        assignedStaff: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
      },
      orderBy: { createdAt: "asc" },
      take: 80,
    }),
  ]);

  return [
    ...posOrders.map((order) => ({ type: "pos", ...normalizePosOrder(order) })),
    ...onlineOrders.map((order) => ({ type: "online", ...order })),
  ];
}

async function completePosPickRequest(id, { actorId }) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      include: { branch: true, items: true, staff: true },
    });
    if (!order) return null;
    if (order.status === "COMPLETED") return updatePosOrderStatus(id, { status: "COMPLETED" });
    if (order.status === "CANCELLED") {
      throw {
        status: 400,
        message: "Cancelled POS order cannot be picked",
        code: "VALIDATION_ERROR",
      };
    }

    for (const item of order.items) {
      await consumeBranchInventory(tx, {
        branchId: order.branchId,
        item,
        type: "POS_SALE",
        actorId,
        posOrderId: order.id,
      });
    }

    const updated = await tx.posOrder.update({
      where: { id: Number(id) },
      data: { status: "COMPLETED" },
      select: {
        id: true,
        totalAmount: true,
        paymentMethod: true,
        status: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        staff: { select: { id: true, fullName: true } },
        shift: { select: { id: true, name: true, status: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
      },
    });

    await notifyUsers(tx, [{ id: order.staffId }], {
      title: `POS order #${order.id} đã xuất hàng`,
      message: `Warehouse đã xác nhận xuất hàng cho đơn POS tại ${order.branch?.name || "chi nhánh"}. POS có thể bàn giao cho khách.`,
    });

    return updated;
  });

  return orders.map(normalizePosOrder);
}

async function updateShift(id, { branchId, name, status, actorId }) {
  const data = {};
  if (branchId !== undefined) data.branchId = Number(branchId);
  if (name !== undefined) data.name = name;
  if (status !== undefined) data.status = status;
  if (status === "CLOSED") {
    data.endTime = new Date();
    data.closedAt = new Date();
    data.closedBy = Number(actorId);
  }

  return prisma.shift.update({
    where: { id: Number(id) },
    data,
    select: {
      id: true,
      name: true,
      status: true,
      startTime: true,
      endTime: true,
      closedAt: true,
      totalRevenue: true,
      branch: { select: { id: true, name: true } },
      opener: { select: { id: true, fullName: true } },
      closer: { select: { id: true, fullName: true } },
      shiftStaffs: {
        select: {
          id: true,
          staff: { select: { id: true, fullName: true } },
        },
      },
    },
  });
}

async function assignShiftStaff(id, { staffId }) {
  return prisma.$transaction(async (tx) => {
    const shift = await tx.shift.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        branchId: true,
      },
    });

    if (!shift) return null;

    const existingAssignment = await tx.shiftStaff.findFirst({
      where: {
        shiftId: Number(id),
        staffId: Number(staffId),
        leftAt: null,
      },
      select: { id: true },
    });

    if (!existingAssignment) {
      await tx.shiftStaff.create({
        data: {
          shiftId: Number(id),
          staffId: Number(staffId),
        },
      });
    }

    return tx.shift.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        name: true,
        status: true,
        startTime: true,
        endTime: true,
        closedAt: true,
        totalRevenue: true,
        branch: { select: { id: true, name: true } },
        opener: { select: { id: true, fullName: true } },
        closer: { select: { id: true, fullName: true } },
        shiftStaffs: {
          select: {
            id: true,
            staff: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });
  });
}

const completeOnlinePickOrderSelect = {
  id: true,
  status: true,
  paymentMethod: true,
  totalAmount: true,
  shippingFee: true,
  shippingProvider: true,
  shippingOrderCode: true,
  trackingUrl: true,
  shippingAddress: true,
  trackingNumber: true,
  note: true,
  createdAt: true,
  branchId: true,
  customerId: true,
  branch: { select: { id: true, name: true } },
  customer: { select: customerWithPhoneSelect },
  assignedStaff: { select: { id: true, fullName: true } },
  items: { select: { id: true, productId: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
  payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
  statusHistories: {
    select: {
      id: true,
      oldStatus: true,
      newStatus: true,
      changedAt: true,
      changer: { select: { id: true, fullName: true } },
    },
    orderBy: { changedAt: "desc" },
    take: 12,
  },
};

async function completeOnlinePickRequest(id, { actorId }) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: Number(id) },
      select: completeOnlinePickOrderSelect,
    });
    if (!order) return null;
    if (order.status === "SHIPPING") return normalizeCustomerPhone(order);
    if (order.status !== "PREPARING") {
      throw { status: 400, message: "Warehouse chỉ được xử lý đơn PREPARING", code: "INVALID_WORKFLOW_TRANSITION" };
    }

    for (const item of order.items) {
      await consumeBranchInventory(tx, {
        branchId: order.branchId,
        item,
        type: "ONLINE_SALE",
        actorId,
        onlineOrderId: order.id,
      });
    }

    const shippingOrderCode = `GHN-MOCK-${order.id}-${Date.now()}`;
    const trackingUrl = `/shipper?code=${encodeURIComponent(shippingOrderCode)}`;
    const shippedAt = new Date();

    await tx.orderStatusHistory.create({
      data: {
        orderId: Number(id),
        oldStatus: order.status,
        newStatus: "SHIPPING",
        changedBy: Number(actorId),
      },
    });

    const updated = await tx.order.update({
      where: { id: Number(id) },
      data: {
        status: "SHIPPING",
        packedAt: shippedAt,
        shippedAt,
        assignedStaffId: Number(actorId),
        shippingProvider: "MOCK_GHN",
        shippingOrderCode,
        trackingUrl,
        trackingNumber: shippingOrderCode,
      },
      select: completeOnlinePickOrderSelect,
    });

    await notifyRole(tx, {
      roleName: ROLES.CUSTOMER_SERVICE_STAFF,
      branchId: order.branchId,
      title: `Đơn online #${order.id} đang giao`,
      message: `Warehouse đã xuất hàng tại ${order.branch?.name || "chi nhánh"} và bàn giao cho shipper mock.`,
    });

    await notifyUsers(tx, [{ id: order.customerId }], {
      title: `Đơn hàng #${order.id} đang được giao`,
      message: "Đơn hàng đang được giao.",
    });

    return normalizeCustomerPhone(updated);
  });
}

async function listOnlineOrders({ branchIds, status }) {
  return prisma.order.findMany({
    where: {
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      status: true,
      paymentMethod: true,
      totalAmount: true,
      shippingFee: true,
      shippingProvider: true,
      shippingOrderCode: true,
      trackingUrl: true,
      shippingAddress: true,
      trackingNumber: true,
      note: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      customer: { select: { id: true, fullName: true, email: true } },
      assignedStaff: { select: { id: true, fullName: true } },
      items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
      payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
      statusHistories: {
        select: {
          id: true,
          oldStatus: true,
          newStatus: true,
          changedAt: true,
          changer: { select: { id: true, fullName: true } },
        },
        orderBy: { changedAt: "desc" },
        take: 12,
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

function splitShippingAddress(value) {
  const [name = "", phone = "", email = "", ...rest] = String(value || "")
    .split("|")
    .map((part) => part.trim());

  return {
    name,
    phone,
    email,
    address: rest.join(" | "),
  };
}

async function updateOnlineOrderDetails(id, payload = {}) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        customerId: true,
        shippingAddress: true,
        customer: { select: customerWithPhoneSelect },
      },
    });

    if (!current) return null;

    const currentShipping = splitShippingAddress(current.shippingAddress);
    const nextName = payload.customerName ?? current.customer?.fullName ?? currentShipping.name;
    const nextPhone = payload.customerPhone ?? current.customer?.profiles?.[0]?.phone ?? currentShipping.phone;
    const nextEmail = payload.customerEmail ?? current.customer?.email ?? currentShipping.email;
    const nextAddress = payload.shippingAddressLine ?? currentShipping.address;
    const nextShippingAddress = [nextName, nextPhone, nextEmail, nextAddress].filter(Boolean).join(" | ");

    if (current.customerId) {
      await tx.user.update({
        where: { id: current.customerId },
        data: {
          ...(payload.customerName !== undefined ? { fullName: payload.customerName || null } : {}),
          ...(payload.customerEmail !== undefined ? { email: payload.customerEmail || null } : {}),
        },
      });
      if (payload.customerPhone !== undefined) {
        const defaultProfile = current.customer?.profiles?.[0];
        if (defaultProfile?.id) {
          await tx.profile.update({
            where: { id: defaultProfile.id },
            data: { phone: payload.customerPhone || null },
          });
        } else {
          await tx.profile.create({
            data: { userId: current.customerId, phone: payload.customerPhone || null, isDefault: true },
          });
        }
      }
    }

    await tx.order.update({
      where: { id: Number(id) },
      data: {
        ...(nextShippingAddress ? { shippingAddress: nextShippingAddress } : {}),
        ...(payload.note !== undefined ? { note: payload.note || null } : {}),
        ...(payload.branchId !== undefined ? { branchId: Number(payload.branchId) } : {}),
      },
    });

    const updated = await tx.order.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingProvider: true,
        shippingOrderCode: true,
        trackingUrl: true,
        shippingAddress: true,
        trackingNumber: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: customerWithPhoneSelect },
        assignedStaff: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
        payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
        statusHistories: {
          select: {
            id: true,
            oldStatus: true,
            newStatus: true,
            changedAt: true,
            changer: { select: { id: true, fullName: true } },
          },
          orderBy: { changedAt: "desc" },
          take: 12,
        },
      },
    });
    return normalizeCustomerPhone(updated);
  });
}

async function updateOnlineOrderStatus(id, { status, actorId, shipping }) {
  const dateFields = {
    CONFIRMED: "confirmedAt",
    READY_TO_SHIP: "packedAt",
    SHIPPING: "shippedAt",
    DELIVERED: "deliveredAt",
    CANCELLED: "cancelledAt",
  };

  return prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        status: true,
        branchId: true,
        customerId: true,
        branch: { select: { name: true } },
      },
    });
    if (!current) return null;

    const data = {
      status,
      assignedStaffId: Number(actorId),
      ...(dateFields[status] ? { [dateFields[status]]: new Date() } : {}),
      ...(shipping ? {
        shippingProvider: shipping.shippingProvider,
        shippingOrderCode: shipping.shippingOrderCode,
        trackingUrl: shipping.trackingUrl,
        trackingNumber: shipping.shippingOrderCode,
      } : {}),
    };

    await tx.order.update({ where: { id: Number(id) }, data });
    await tx.orderStatusHistory.create({
      data: {
        orderId: Number(id),
        oldStatus: current.status,
        newStatus: status,
        changedBy: Number(actorId),
      },
    });

    const updated = await tx.order.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingAddress: true,
        trackingNumber: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        assignedStaff: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
        payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
      },
    });

    if (status === "PREPARING") {
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.branchId,
        title: `Online order #${current.id} cần lấy hàng`,
        message: `Service đã chuyển đơn tại ${current.branch?.name || "chi nhánh"} sang ${status}. Warehouse cần xác nhận tồn và xuất hàng.`,
      });
    }

    if (status === "SHIPPING") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đang giao`,
        message: "Đơn hàng của bạn đã được bàn giao để vận chuyển.",
      });
    }

    if (status === "DELIVERED") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đã hoàn tất`,
        message: "Cảm ơn bạn đã mua hàng. Bạn có thể gửi phản hồi hoặc yêu cầu hỗ trợ nếu cần.",
      });
    }

    if (status === "CANCELLED") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đã hủy`,
        message: "Đơn hàng đã được hủy. Vui lòng liên hệ chăm sóc khách hàng nếu cần hỗ trợ thêm.",
      });
    }

    return updated;
  });
}

async function listCustomers({ search }) {
  return prisma.user.findMany({
    where: {
      role: { name: "CUSTOMER" },
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
              { profiles: { some: { phone: { contains: search, mode: "insensitive" } } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      profiles: {
        select: {
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
        take: 1,
      },
      orders: { select: { id: true, totalAmount: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 3 },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  return orders.map(normalizePosOrder);
}

async function getCustomerById(id) {
  return prisma.user.findFirst({
    where: {
      id: Number(id),
      role: { name: "CUSTOMER" },
      deletedAt: null,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      profiles: {
        select: {
          id: true,
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
      },
    },
  });
}

async function createCustomer({ fullName, email, phone, address, status, password }) {
  const customerRole = await prisma.role.findUnique({
    where: { name: ROLES.CUSTOMER },
    select: { id: true },
  });

  if (!customerRole) {
    throw { status: 500, message: "Customer role is missing", code: "ROLE_NOT_FOUND" };
  }

  return prisma.user.create({
    data: {
      fullName: String(fullName).trim(),
      email: String(email).trim().toLowerCase(),
      password,
      status,
      roleId: customerRole.id,
      profiles: {
        create: [{
          phone: phone ? String(phone).trim() : null,
          address: address ? String(address).trim() : null,
          isDefault: true,
        }],
      },
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      profiles: {
        select: {
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
        take: 1,
      },
    },
  });
}

async function updateCustomer(id, payload = {}) {
  const current = await getCustomerById(id);
  if (!current) return null;

  return prisma.$transaction(async (tx) => {
    const data = {};
    if (payload.fullName !== undefined) data.fullName = String(payload.fullName).trim();
    if (payload.email !== undefined) data.email = String(payload.email).trim().toLowerCase();
    if (payload.status !== undefined) data.status = payload.status;

    if (Object.keys(data).length) {
      await tx.user.update({
        where: { id: Number(id) },
        data,
      });
    }

    const currentProfile = current.profiles?.[0];
    const profileData = {};
    if (payload.phone !== undefined) profileData.phone = payload.phone ? String(payload.phone).trim() : null;
    if (payload.address !== undefined) profileData.address = payload.address ? String(payload.address).trim() : null;

    if (Object.keys(profileData).length) {
      if (currentProfile?.id) {
        await tx.profile.update({
          where: { id: currentProfile.id },
          data: profileData,
        });
      } else {
        await tx.profile.create({
          data: {
            userId: Number(id),
            ...profileData,
            isDefault: true,
          },
        });
      }
    }

    return tx.user.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        fullName: true,
        email: true,
        status: true,
        createdAt: true,
        profiles: {
          select: {
            phone: true,
            address: true,
            isDefault: true,
          },
          orderBy: { isDefault: "desc" },
          take: 1,
        },
      },
    });
  });
}

async function getCustomerCareHistory(customerId) {
  return prisma.user.findFirst({
    where: {
      id: Number(customerId),
      role: { name: ROLES.CUSTOMER },
      deletedAt: null,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      profiles: {
        select: {
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
      },
      orders: {
        select: {
          id: true,
          status: true,
          totalAmount: true,
          shippingAddress: true,
          trackingNumber: true,
          note: true,
          createdAt: true,
          branch: { select: { id: true, name: true } },
          items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
          payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
          statusHistories: {
            select: {
              id: true,
              oldStatus: true,
              newStatus: true,
              changedAt: true,
              changer: { select: { id: true, fullName: true } },
            },
            orderBy: { changedAt: "desc" },
            take: 20,
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
      ticketsCreated: {
        select: {
          id: true,
          type: true,
          status: true,
          subject: true,
          message: true,
          resolution: true,
          createdAt: true,
          updatedAt: true,
          resolvedAt: true,
          branch: { select: { id: true, name: true } },
          assignedService: { select: { id: true, fullName: true } },
          assignedTech: { select: { id: true, fullName: true } },
          resolver: { select: { id: true, fullName: true } },
          order: { select: { id: true, status: true } },
          posOrder: { select: { id: true, status: true } },
          product: { select: { id: true, name: true, sku: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      },
    },
  });
}

async function listCustomerTickets({ branchIds, status, type }) {
  const tickets = await prisma.customerTicket.findMany({
    where: {
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
    },
    select: {
      id: true,
      type: true,
      status: true,
      subject: true,
      message: true,
      resolution: true,
      createdAt: true,
      updatedAt: true,
      resolvedAt: true,
      branch: { select: { id: true, name: true } },
      customer: { select: customerWithPhoneSelect },
      assignedService: { select: { id: true, fullName: true } },
      assignedTech: { select: { id: true, fullName: true } },
      resolver: { select: { id: true, fullName: true } },
      order: { select: { id: true, status: true } },
      posOrder: { select: { id: true, status: true } },
      product: { select: { id: true, name: true, sku: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return tickets.map(normalizeCustomerPhone);
}

async function createCustomerTicket({ customerId, branchId, orderId, posOrderId, productId, type, subject, message }) {
  return prisma.$transaction(async (tx) => {
    let effectiveBranchId = branchId ? Number(branchId) : null;

    if (!effectiveBranchId && orderId) {
      const order = await tx.order.findUnique({ where: { id: Number(orderId) }, select: { branchId: true } });
      effectiveBranchId = order?.branchId || null;
    }

    if (!effectiveBranchId && posOrderId) {
      const order = await tx.posOrder.findUnique({ where: { id: Number(posOrderId) }, select: { branchId: true } });
      effectiveBranchId = order?.branchId || null;
    }

    const ticket = await tx.customerTicket.create({
      data: {
        customerId: customerId ? Number(customerId) : null,
        branchId: effectiveBranchId,
        orderId: orderId ? Number(orderId) : null,
        posOrderId: posOrderId ? Number(posOrderId) : null,
        productId: productId ? Number(productId) : null,
        type,
        subject,
        message,
      },
      select: {
        id: true,
        type: true,
        status: true,
        subject: true,
        message: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        product: { select: { id: true, name: true, sku: true } },
      },
    });

    await notifyRole(tx, {
      roleName: ROLES.CUSTOMER_SERVICE_STAFF,
      branchId: ticket.branch?.id,
      title: `Customer ticket #${ticket.id}`,
      message: `${ticket.customer?.fullName || ticket.customer?.email || "Customer"} sent ${ticket.type}: ${ticket.subject}`,
    });

    return ticket;
  });
}

async function updateCustomerTicketStatus(id, { status, actorId, resolution }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.customerTicket.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        customerId: true,
        branchId: true,
        type: true,
        status: true,
        subject: true,
      },
    });

    if (!current) return null;

    const updated = await tx.customerTicket.update({
      where: { id: current.id },
      data: {
        status,
        assignedServiceId: ["SERVICE_REVIEWING", "WAITING_CUSTOMER"].includes(status) ? Number(actorId) : undefined,
        assignedTechId: status === "TECH_REVIEWING" ? Number(actorId) : undefined,
        resolvedBy: ["RESOLVED", "CLOSED", "CANCELLED"].includes(status) ? Number(actorId) : null,
        resolvedAt: ["RESOLVED", "CLOSED", "CANCELLED"].includes(status) ? new Date() : null,
        resolution: resolution || undefined,
      },
      select: {
        id: true,
        type: true,
        status: true,
        subject: true,
        message: true,
        resolution: true,
        createdAt: true,
        updatedAt: true,
        resolvedAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        assignedService: { select: { id: true, fullName: true } },
        assignedTech: { select: { id: true, fullName: true } },
        resolver: { select: { id: true, fullName: true } },
        order: { select: { id: true, status: true } },
        posOrder: { select: { id: true, status: true } },
        product: { select: { id: true, name: true, sku: true } },
      },
    });

    if (status === "ESCALATED_TO_TECH" || status === "TECH_REVIEWING") {
      await notifyRole(tx, {
        roleName: ROLES.TECHNICAL_STAFF,
        branchId: current.branchId,
        title: `Ticket needs tech #${current.id}`,
        message: `${current.subject} needs technical review.`,
      });
    }

    if (["RESOLVED", "CLOSED"].includes(status) && current.customerId) {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Ticket #${current.id} updated`,
        message: resolution || `Your support request has been marked ${status}.`,
      });
    }

    return updated;
  });
}

async function listProcurementRequests({ branchIds, status }) {
  return prisma.procurementRequest.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      supervisorApprovedAt: true,
      opsReviewedAt: true,
      bodApprovedAt: true,
      completedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      supplier: { select: { id: true, name: true } },
      requester: { select: { id: true, fullName: true } },
      supervisorApprover: { select: { id: true, fullName: true } },
      opsReviewer: { select: { id: true, fullName: true } },
      bodApprover: { select: { id: true, fullName: true } },
      importReceipt: { select: { id: true, createdAt: true } },
      items: { select: { id: true, quantity: true, estimatedImportPrice: true, product: { select: { id: true, name: true, sku: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

async function createProcurementRequest({ warehouseId, supplierId, requestedBy, note, items, status = "PENDING_SUPERVISOR_APPROVAL", actorId }) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.procurementRequest.create({
      data: {
        warehouseId: Number(warehouseId),
        supplierId: supplierId ? Number(supplierId) : null,
        requestedBy: Number(requestedBy),
        status,
        note: note || null,
        supervisorApprovedBy: status === "SUPERVISOR_APPROVED" ? Number(actorId || requestedBy) : null,
        supervisorApprovedAt: status === "SUPERVISOR_APPROVED" ? new Date() : null,
        opsReviewedBy: status === "WAITING_BOD_APPROVAL" ? Number(actorId || requestedBy) : null,
        opsReviewedAt: status === "WAITING_BOD_APPROVAL" ? new Date() : null,
        items: {
          create: items.map((item) => ({
            productId: Number(item.productId),
            quantity: Number(item.quantity),
            estimatedImportPrice: Number(item.estimatedImportPrice || 0),
          })),
        },
      },
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        supplier: { select: { id: true, name: true } },
        requester: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, estimatedImportPrice: true, product: { select: { id: true, name: true, sku: true } } } },
      },
    });

    if (status === "PENDING_SUPERVISOR_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: request.warehouse.branch.id,
        title: `Procurement request #${request.id}`,
        message: `${request.requester?.fullName || "Warehouse"} requested stock for ${request.warehouse.branch.name}. Supervisor approval is required.`,
      });
    }

    if (status === "SUPERVISOR_APPROVED") {
      await notifyRole(tx, {
        roleName: ROLES.OPERATIONS_MANAGER,
        title: `Procurement approved by supervisor #${request.id}`,
        message: `${request.warehouse.branch.name} needs Ops review for stock replenishment.`,
      });
    }

    if (status === "WAITING_BOD_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.BOD,
        title: `Procurement needs BOD approval #${request.id}`,
        message: `Ops sent procurement request from ${request.warehouse.branch.name} to BOD.`,
      });
    }

    return request;
  });
}

async function escalateFaultyProductToBod({ faultyProductId, actorId, note }) {
  return prisma.$transaction(async (tx) => {
    const faultyProduct = await tx.faultyProduct.findUnique({
      where: { id: Number(faultyProductId) },
      select: {
        id: true,
        quantity: true,
        reason: true,
        status: true,
        createdAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        product: { select: { id: true, name: true, sku: true } },
        reporter: { select: { id: true, fullName: true } },
      },
    });

    if (!faultyProduct) return null;

    await notifyRole(tx, {
      roleName: ROLES.BOD,
      title: `Faulty stock escalation #${faultyProduct.id}`,
      message: [
        `${faultyProduct.product?.name || "Sản phẩm"} (${faultyProduct.product?.sku || "-"}) cần quyết định xử lý từ BOD.`,
        `Chi nhánh: ${faultyProduct.warehouse?.branch?.name || "-"}`,
        `Kho: ${faultyProduct.warehouse?.name || "-"}`,
        `Số lượng: ${faultyProduct.quantity || 0}`,
        `Trạng thái: ${faultyProduct.status || "-"}`,
        `Lý do: ${faultyProduct.reason || "-"}`,
        note || "",
      ].filter(Boolean).join("\n"),
    });

    if (actorId) {
      await notifyUsers(tx, [{ id: Number(actorId) }], {
        title: `Đã gửi escalation hàng lỗi #${faultyProduct.id}`,
        message: `Yêu cầu xử lý case hàng lỗi đã được gửi lên BOD.`,
      });
    }

    return {
      ...faultyProduct,
      escalatedAt: new Date().toISOString(),
      escalationNote: note || "",
    };
  });
}

async function updateProcurementRequestStatus(id, { status, actorId, items }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.procurementRequest.findUnique({
      where: { id: Number(id) },
      include: {
        items: true,
        warehouse: { include: { branch: true } },
      },
    });

    if (!current) return null;

    const data = { status };
    if (status === "SUPERVISOR_APPROVED") {
      data.supervisorApprovedBy = Number(actorId);
      data.supervisorApprovedAt = new Date();
    }
    if (status === "OPS_REVIEWING" || status === "WAITING_BOD_APPROVAL") {
      data.opsReviewedBy = Number(actorId);
      data.opsReviewedAt = new Date();
    }
    if (status === "BOD_APPROVED") {
      data.bodApprovedBy = Number(actorId);
      data.bodApprovedAt = new Date();
    }
    if (status === "COMPLETED") {
      data.completedAt = new Date();
    }

    if (status === "COMPLETED") {
      if (!current.supplierId) {
        throw { status: 400, message: "Supplier is required to complete procurement", code: "VALIDATION_ERROR" };
      }

      const receiptItems = Array.isArray(items) && items.length
        ? items.map((item) => ({
            productId: Number(item.productId),
            quantity: Number(item.quantity),
            importPrice: Number(item.estimatedImportPrice || 0),
          }))
        : current.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            importPrice: item.estimatedImportPrice,
          }));

      const receipt = await tx.importReceipt.create({
        data: {
          warehouseId: current.warehouseId,
          supplierId: current.supplierId,
          createdBy: Number(actorId),
          note: current.note || `Procurement request #${current.id}`,
          items: {
            create: receiptItems,
          },
        },
        include: { items: true },
      });

      for (const item of receipt.items) {
        await tx.inventory.upsert({
          where: {
            uq_inventories_wh_prod: {
              warehouseId: receipt.warehouseId,
              productId: item.productId,
            },
          },
          update: { availableQuantity: { increment: item.quantity } },
          create: {
            warehouseId: receipt.warehouseId,
            productId: item.productId,
            availableQuantity: item.quantity,
          },
        });
        await tx.inventoryTransaction.create({
          data: {
            warehouseId: receipt.warehouseId,
            productId: item.productId,
            type: "GOODS_RECEIPT",
            quantity: item.quantity,
            importReceiptId: receipt.id,
            createdBy: Number(actorId),
          },
        });
      }

      data.importReceiptId = receipt.id;
    }

    const updated = await tx.procurementRequest.update({
      where: { id: current.id },
      data,
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        supervisorApprovedAt: true,
        opsReviewedAt: true,
        bodApprovedAt: true,
        completedAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        supplier: { select: { id: true, name: true } },
        requester: { select: { id: true, fullName: true } },
        supervisorApprover: { select: { id: true, fullName: true } },
        opsReviewer: { select: { id: true, fullName: true } },
        bodApprover: { select: { id: true, fullName: true } },
        importReceipt: { select: { id: true, createdAt: true } },
        items: { select: { id: true, quantity: true, estimatedImportPrice: true, product: { select: { id: true, name: true, sku: true } } } },
      },
    });

    if (status === "SUPERVISOR_APPROVED") {
      await notifyRole(tx, {
        roleName: ROLES.OPERATIONS_MANAGER,
        title: `Procurement approved by supervisor #${current.id}`,
        message: `${current.warehouse.branch.name} needs Ops review for stock replenishment.`,
      });
    }

    if (status === "WAITING_BOD_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.BOD,
        title: `Procurement needs BOD approval #${current.id}`,
        message: `Ops sent procurement request from ${current.warehouse.branch.name} to BOD.`,
      });
    }

    if (status === "BOD_APPROVED") {
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.warehouse.branchId,
        title: `Procurement approved #${current.id}`,
        message: "BOD approved supplier import. Warehouse can complete receipt when goods arrive.",
      });
    }

    if (status === "COMPLETED") {
      await notifyUsers(tx, [{ id: current.requestedBy }], {
        title: `Procurement completed #${current.id}`,
        message: `Stock has been received at ${current.warehouse.name}.`,
      });
    }

    return updated;
  });
}

async function listNotifications({ userId, unreadOnly = false, limit = 20 }) {
  return prisma.notification.findMany({
    where: {
      userId: Number(userId),
      ...(unreadOnly ? { isRead: false } : {}),
    },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit) || 20,
  });
}

async function markNotificationRead({ userId, id }) {
  const notification = await prisma.notification.findFirst({
    where: {
      id: Number(id),
      userId: Number(userId),
    },
    select: { id: true },
  });

  if (!notification) return null;

  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: true },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      createdAt: true,
    },
  });
}

async function sendBranchReport({ branchId, actorId, summary, note }) {
  return prisma.$transaction(async (tx) => {
    const branch = await tx.branch.findUnique({
      where: { id: Number(branchId) },
      select: { id: true, name: true },
    });

    if (!branch) return null;

    await notifyRole(tx, {
      roleName: ROLES.OPERATIONS_MANAGER,
      title: `Báo cáo chi nhánh ${branch.name}`,
      message: [
        `Supervisor đã gửi báo cáo từ ${branch.name}.`,
        `Doanh thu POS: ${summary.posRevenue}`,
        `Doanh thu online: ${summary.onlineRevenue}`,
        `Đơn tại quầy: ${summary.posOrders}`,
        `Đơn online: ${summary.onlineOrders}`,
        `Hàng lỗi: ${summary.faultyProducts}`,
        note || "",
      ].filter(Boolean).join("\n"),
    });

    await notifyRole(tx, {
      roleName: ROLES.BOD,
      title: `BOD branch report ${branch.name}`,
      message: [
        `Branch report from ${branch.name} is ready for executive review.`,
        `POS revenue: ${summary.posRevenue}`,
        `Online revenue: ${summary.onlineRevenue}`,
        `POS orders: ${summary.posOrders}`,
        `Online orders: ${summary.onlineOrders}`,
        `Faulty products: ${summary.faultyProducts}`,
        note || "",
      ].filter(Boolean).join("\n"),
    });

    return {
      branch,
      sentAt: new Date().toISOString(),
      note: note || "",
      summary,
    };
  });
}

async function listLowStockAlerts({ branchIds, warehouseId, threshold = 5 }) {
  return prisma.inventory.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(warehouseId ? { warehouseId: Number(warehouseId) } : {}),
      availableQuantity: { lte: Number(threshold) },
    },
    select: {
      id: true,
      availableQuantity: true,
      faultyQuantity: true,
      updatedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true, thumbnail: true } },
    },
    orderBy: [{ availableQuantity: "asc" }, { updatedAt: "asc" }],
    take: 120,
  });
}

async function listStocktakingDiscrepancies({ branchIds }) {
  const items = await prisma.stocktaking.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      status: { in: ["SUBMITTED", "CONFIRMED"] },
    },
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      confirmedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      creator: { select: { id: true, fullName: true } },
      confirmer: { select: { id: true, fullName: true } },
      items: {
        select: {
          id: true,
          systemQuantity: true,
          actualQuantity: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  return items
    .map((stocktaking) => ({
      ...stocktaking,
      items: stocktaking.items.filter((item) => Number(item.actualQuantity) !== Number(item.systemQuantity)),
    }))
    .filter((stocktaking) => stocktaking.items.length > 0)
    .map((stocktaking) => ({
      ...stocktaking,
      discrepancyUnits: stocktaking.items.reduce(
        (sum, item) => sum + Math.abs(Number(item.actualQuantity) - Number(item.systemQuantity)),
        0,
      ),
    }));
}

async function reportStocktakingDiscrepancy({ stocktakingId, actorId, severity, note }) {
  return prisma.$transaction(async (tx) => {
    const stocktaking = await tx.stocktaking.findUnique({
      where: { id: Number(stocktakingId) },
      select: {
        id: true,
        status: true,
        createdAt: true,
        warehouse: {
          select: {
            id: true,
            name: true,
            branch: { select: { id: true, name: true } },
          },
        },
        creator: { select: { id: true, fullName: true } },
        items: {
          select: {
            id: true,
            systemQuantity: true,
            actualQuantity: true,
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
    });

    if (!stocktaking) return null;

    const discrepancies = stocktaking.items
      .filter((item) => Number(item.actualQuantity) !== Number(item.systemQuantity))
      .map((item) => ({
        product: item.product,
        systemQuantity: Number(item.systemQuantity),
        actualQuantity: Number(item.actualQuantity),
        discrepancyUnits: Number(item.actualQuantity) - Number(item.systemQuantity),
      }));

    const summary = discrepancies
      .slice(0, 5)
      .map((item) => `${item.product?.sku || item.product?.name}: ${item.discrepancyUnits > 0 ? "+" : ""}${item.discrepancyUnits}`)
      .join(", ");

    await notifyRole(tx, {
      roleName: ROLES.STORE_SUPERVISOR,
      branchId: stocktaking.warehouse?.branch?.id,
      title: `Stocktaking discrepancy #${stocktaking.id}`,
      message: `Warehouse reported discrepancy at ${stocktaking.warehouse?.branch?.name || "-"}. Severity: ${severity}. ${summary}${note ? `\n${note}` : ""}`,
    });

    await notifyRole(tx, {
      roleName: ROLES.OPERATIONS_MANAGER,
      title: `Discrepancy review needed #${stocktaking.id}`,
      message: `Stocktaking discrepancy from ${stocktaking.warehouse?.branch?.name || "-"} requires review. Severity: ${severity}. ${summary}${note ? `\n${note}` : ""}`,
    });

    return {
      stocktakingId: stocktaking.id,
      severity,
      note,
      discrepancies,
      reportedAt: new Date().toISOString(),
      reportedBy: Number(actorId),
    };
  });
}

async function reviewStocktakingDiscrepancy({ stocktakingId, actorId, decision, note }) {
  return prisma.$transaction(async (tx) => {
    const stocktaking = await tx.stocktaking.findUnique({
      where: { id: Number(stocktakingId) },
      select: {
        id: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        creator: { select: { id: true, fullName: true } },
      },
    });

    if (!stocktaking) return null;

    await notifyUsers(tx, [{ id: stocktaking.creator.id }], {
      title: `Stocktaking discrepancy reviewed #${stocktaking.id}`,
      message: `Decision: ${decision}. ${note || ""}`.trim(),
    });

    if (decision === "ESCALATED_TO_OPS") {
      await notifyRole(tx, {
        roleName: ROLES.OPERATIONS_MANAGER,
        title: `Stock discrepancy escalated #${stocktaking.id}`,
        message: `${stocktaking.warehouse?.branch?.name || "-"} discrepancy needs Ops action. ${note || ""}`.trim(),
      });
    }

    if (decision === "ESCALATED_TO_BOD") {
      await notifyRole(tx, {
        roleName: ROLES.BOD,
        title: `Critical stock discrepancy #${stocktaking.id}`,
        message: `${stocktaking.warehouse?.branch?.name || "-"} escalated discrepancy to BOD. ${note || ""}`.trim(),
      });
    }

    return {
      stocktakingId: stocktaking.id,
      decision,
      note,
      reviewedAt: new Date().toISOString(),
      reviewedBy: Number(actorId),
    };
  });
}

async function getStaffSalesReport({ branchIds, branchId, limit = 20 }) {
  const effectiveBranchIds = branchId ? [Number(branchId)] : branchIds;
  const orders = await prisma.posOrder.findMany({
    where: {
      ...(effectiveBranchIds ? { branchId: { in: effectiveBranchIds } } : {}),
      status: { in: ["PAID", "COMPLETED"] },
    },
    select: {
      id: true,
      totalAmount: true,
      status: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      staff: { select: { id: true, fullName: true, email: true } },
      shift: { select: { id: true, name: true } },
      items: { select: { quantity: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const map = new Map();
  orders.forEach((order) => {
    const staffId = Number(order.staff?.id);
    if (!staffId) return;
    if (!map.has(staffId)) {
      map.set(staffId, {
        staffId,
        staffName: order.staff.fullName,
        email: order.staff.email,
        branch: order.branch,
        totalOrders: 0,
        totalUnits: 0,
        totalRevenue: 0,
        lastOrderAt: order.createdAt,
      });
    }

    const current = map.get(staffId);
    current.totalOrders += 1;
    current.totalUnits += order.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    current.totalRevenue += decimalToNumber(order.totalAmount);
    if (!current.lastOrderAt || new Date(order.createdAt) > new Date(current.lastOrderAt)) {
      current.lastOrderAt = order.createdAt;
    }
  });

  return [...map.values()]
    .sort((a, b) => b.totalRevenue - a.totalRevenue || b.totalOrders - a.totalOrders)
    .slice(0, Number(limit));
}

async function getBranchPerformanceReport({ branchIds, limit = 20 }) {
  const branches = await prisma.branch.findMany({
    where: branchIds ? { id: { in: branchIds } } : {},
    select: {
      id: true,
      name: true,
      city: true,
      district: true,
      posOrders: {
        where: { status: { in: ["PAID", "COMPLETED"] } },
        select: { id: true, totalAmount: true },
      },
      orders: {
        where: { status: { not: "CANCELLED" } },
        select: { id: true, totalAmount: true, status: true },
      },
      warehouses: {
        select: {
          inventories: {
            select: {
              availableQuantity: true,
              faultyQuantity: true,
            },
          },
          faultyProducts: {
            select: {
              id: true,
              status: true,
            },
          },
        },
      },
    },
    take: Number(limit),
  });

  return branches.map((branch) => ({
    id: branch.id,
    name: branch.name,
    city: branch.city,
    district: branch.district,
    posRevenue: branch.posOrders.reduce((sum, order) => sum + decimalToNumber(order.totalAmount), 0),
    onlineRevenue: branch.orders.reduce((sum, order) => sum + decimalToNumber(order.totalAmount), 0),
    posOrders: branch.posOrders.length,
    onlineOrders: branch.orders.length,
    pendingOnlineOrders: branch.orders.filter((order) => ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING", "READY_TO_SHIP", "SHIPPING"].includes(order.status)).length,
    faultyCases: branch.warehouses.flatMap((warehouse) => warehouse.faultyProducts).length,
    openFaultyCases: branch.warehouses.flatMap((warehouse) => warehouse.faultyProducts).filter((item) => ["PENDING", "REPAIRING", "WARRANTY"].includes(item.status)).length,
    availableUnits: branch.warehouses.flatMap((warehouse) => warehouse.inventories).reduce((sum, inventory) => sum + Number(inventory.availableQuantity || 0), 0),
    faultyUnits: branch.warehouses.flatMap((warehouse) => warehouse.inventories).reduce((sum, inventory) => sum + Number(inventory.faultyQuantity || 0), 0),
  })).sort((a, b) => (b.posRevenue + b.onlineRevenue) - (a.posRevenue + a.onlineRevenue));
}

async function getSlowMovingInventoryReport({ branchIds, daysWithoutMovement = 30, limit = 50 }) {
  const inventories = await prisma.inventory.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      availableQuantity: { gt: 0 },
    },
    select: {
      id: true,
      availableQuantity: true,
      updatedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true, thumbnail: true } },
      inventoryTransactions: {
        select: { id: true, createdAt: true, type: true, quantity: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { updatedAt: "asc" },
    take: Number(limit) * 4,
  });

  const now = Date.now();
  return inventories
    .map((inventory) => {
      const lastMovementAt = inventory.inventoryTransactions[0]?.createdAt || inventory.updatedAt;
      const staleDays = Math.floor((now - new Date(lastMovementAt).getTime()) / (1000 * 60 * 60 * 24));
      return {
        id: inventory.id,
        availableQuantity: inventory.availableQuantity,
        warehouse: inventory.warehouse,
        product: inventory.product,
        lastMovementAt,
        staleDays,
      };
    })
    .filter((item) => item.staleDays >= Number(daysWithoutMovement))
    .sort((a, b) => b.staleDays - a.staleDays || b.availableQuantity - a.availableQuantity)
    .slice(0, Number(limit));
}

async function getFaultyProductAnalytics({ branchIds }) {
  const items = await prisma.faultyProduct.findMany({
    where: branchIds ? { warehouse: { branchId: { in: branchIds } } } : {},
    select: {
      id: true,
      quantity: true,
      status: true,
      createdAt: true,
      product: { select: { id: true, name: true, sku: true } },
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const byStatus = {};
  const byProduct = new Map();
  items.forEach((item) => {
    byStatus[item.status] = (byStatus[item.status] || 0) + Number(item.quantity || 0);
    const key = Number(item.product.id);
    if (!byProduct.has(key)) {
      byProduct.set(key, {
        product: item.product,
        totalQuantity: 0,
        cases: 0,
        latestCaseAt: item.createdAt,
      });
    }
    const current = byProduct.get(key);
    current.totalQuantity += Number(item.quantity || 0);
    current.cases += 1;
    if (new Date(item.createdAt) > new Date(current.latestCaseAt)) {
      current.latestCaseAt = item.createdAt;
    }
  });

  return {
    totalCases: items.length,
    totalUnits: items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    byStatus,
    topProducts: [...byProduct.values()]
      .sort((a, b) => b.totalQuantity - a.totalQuantity || b.cases - a.cases)
      .slice(0, 20),
  };
}

async function getPosOrderInvoice({ branchIds, id }) {
  const invoice = await prisma.posOrder.findFirst({
    where: {
      id: Number(id),
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
    },
    select: {
      id: true,
      totalAmount: true,
      paymentMethod: true,
      status: true,
      note: true,
      createdAt: true,
      branch: {
        select: {
          id: true,
          name: true,
          address: true,
          city: true,
          district: true,
          phone: true,
          email: true,
        },
      },
      staff: { select: { id: true, fullName: true, email: true } },
      shift: { select: { id: true, name: true, startTime: true, endTime: true, status: true } },
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      },
      payments: {
        select: {
          id: true,
          method: true,
          amount: true,
          status: true,
          transactionCode: true,
          paidAt: true,
        },
      },
    },
  });

  return normalizePosOrder(invoice);
}

async function listProcurementApprovalHistory({ branchIds, limit = 50 }) {
  const items = await prisma.procurementRequest.findMany({
    where: branchIds ? { warehouse: { branchId: { in: branchIds } } } : {},
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      supervisorApprovedAt: true,
      opsReviewedAt: true,
      bodApprovedAt: true,
      completedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      supplier: { select: { id: true, name: true } },
      requester: { select: { id: true, fullName: true } },
      supervisorApprover: { select: { id: true, fullName: true } },
      opsReviewer: { select: { id: true, fullName: true } },
      bodApprover: { select: { id: true, fullName: true } },
      importReceipt: { select: { id: true, createdAt: true } },
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });

  return items.map((item) => ({
    ...item,
    approvalHistory: [
      { step: "REQUESTED", at: item.createdAt, by: item.requester },
      item.supervisorApprovedAt ? { step: "SUPERVISOR_APPROVED", at: item.supervisorApprovedAt, by: item.supervisorApprover } : null,
      item.opsReviewedAt ? { step: "OPS_REVIEWED", at: item.opsReviewedAt, by: item.opsReviewer } : null,
      item.bodApprovedAt ? { step: "BOD_APPROVED", at: item.bodApprovedAt, by: item.bodApprover } : null,
      item.completedAt ? { step: "COMPLETED", at: item.completedAt, by: item.requester, importReceipt: item.importReceipt } : null,
    ].filter(Boolean),
  }));
}

async function listFaultyProductDecisionHistory({ branchIds, limit = 50 }) {
  const items = await prisma.faultyProduct.findMany({
    where: branchIds ? { warehouse: { branchId: { in: branchIds } } } : {},
    select: {
      id: true,
      quantity: true,
      reason: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true } },
      reporter: { select: { id: true, fullName: true } },
      resolver: { select: { id: true, fullName: true } },
      diagnostics: {
        select: {
          id: true,
          issue: true,
          status: true,
          createdAt: true,
          technician: { select: { id: true, fullName: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });

  return items.map((item) => ({
    ...item,
    decisionHistory: [
      { step: "REPORTED", at: item.createdAt, by: item.reporter, status: item.status, reason: item.reason },
      ...item.diagnostics.map((diagnostic) => ({
        step: "DIAGNOSED",
        at: diagnostic.createdAt,
        by: diagnostic.technician,
        status: diagnostic.status,
        issue: diagnostic.issue,
      })),
      item.resolvedAt ? { step: "RESOLVED", at: item.resolvedAt, by: item.resolver, status: item.status } : null,
    ].filter(Boolean),
  }));
}

async function getBodSummary({ branchIds }) {
  const orderWhere = branchIds ? { branchId: { in: branchIds } } : {};
  const [customers, leads, revenue, cancelled, latestOrders] = await Promise.all([
    prisma.user.count({ where: { role: { name: "CUSTOMER" }, deletedAt: null } }),
    prisma.order.count({ where: { ...orderWhere, status: "PENDING_CONFIRMATION" } }),
    prisma.order.aggregate({ where: { ...orderWhere, status: { not: "CANCELLED" } }, _sum: { totalAmount: true } }),
    prisma.order.count({ where: { ...orderWhere, status: "CANCELLED" } }),
    prisma.order.findMany({
      where: orderWhere,
      select: {
        id: true,
        status: true,
        totalAmount: true,
        createdAt: true,
        customer: { select: { id: true, fullName: true, email: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  return {
    customers,
    leads,
    revenue: decimalToNumber(revenue._sum.totalAmount),
    cancelled,
    latestOrders: latestOrders.map((order) => ({
      ...order,
      totalAmount: decimalToNumber(order.totalAmount),
    })),
  };
}

function roleHasGlobalScope(roleName) {
  return [
    ROLES.SYSTEM_ADMIN,
    ROLES.OPERATIONS_MANAGER,
    ROLES.HR_MANAGER,
    ROLES.BOD,
    ROLES.PRODUCT_MANAGER,
  ].includes(roleName);
}

function deriveBranchIds(userScope) {
  if (!userScope) return [];
  if (roleHasGlobalScope(userScope.role?.name)) return null;

  const ids = new Set([
    ...(userScope.branchStaffs || []).map((item) => item.branchId),
    ...(userScope.managedBranches || []).map((item) => item.id),
  ]);

  return [...ids];
}

export {
  cancelPosOrder,
  closeShift,
  createCustomer,
  createFaultyProduct,
  createImportReceipt,
  createPosSale,
  createCustomerTicket,
  createProcurementRequest,
  createStocktaking,
  createTransferRequest,
  escalateFaultyProductToBod,
  assignShiftStaff,
  deriveBranchIds,
  findUserScope,
  getBranchPerformanceReport,
  getBodSummary,
  getCustomerById,
  getCustomerCareHistory,
  getFaultyProductAnalytics,
  listFaultyProductDecisionHistory,
  getOverview,
  getPosOrderInvoice,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listCustomers,
  listCustomerTickets,
  listBranchesByScope,
  listFaultyProducts,
  listImportReceipts,
  listInventory,
  listLowStockAlerts,
  listInventoryTransactions,
  listNotifications,
  listOnlineOrders,
  listPosOrders,
  listProcurementApprovalHistory,
  listProcurementRequests,
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
  listWarehousePickRequests,
  listShifts,
  listSuppliers,
  listStocktakings,
  listTransfers,
  listWarehousesByScope,
  openShift,
  updateShift,
  markNotificationRead,
  sendBranchReport,
  updateOnlineOrderDetails,
  updateOnlineOrderStatus,
  updatePosOrderStatus,
  updateCustomer,
  completeOnlinePickRequest,
  completePosPickRequest,
  updateCustomerTicketStatus,
  updateFaultyProductStatus,
  updateStocktakingStatus,
  updateProcurementRequestStatus,
  updateTransferRequestStatus,
};
