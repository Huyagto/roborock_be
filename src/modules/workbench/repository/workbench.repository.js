import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";

function decimalToNumber(value) {
  return value == null ? 0 : Number(value);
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
  return prisma.transferRequest.create({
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
  return prisma.stocktaking.create({
    data: {
      warehouseId: Number(warehouseId),
      createdBy: Number(createdBy),
      note: note || null,
      items: {
        create: items.map((item) => ({
          productId: Number(item.productId),
          systemQuantity: Number(item.systemQuantity || 0),
          actualQuantity: Number(item.actualQuantity || 0),
        })),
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
  return prisma.faultyProduct.update({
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

    return tx.faultyProduct.findUnique({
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
  return prisma.posOrder.findMany({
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
}

async function createPosSale({ branchId, shiftId, staffId, paymentMethod, note, items }) {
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
    const totalAmount = orderItems.reduce((sum, item) => sum + item.quantity * item.price, 0);

    const order = await tx.posOrder.create({
      data: {
        branchId: Number(branchId),
        staffId: Number(staffId),
        shiftId: Number(shiftId),
        paymentMethod,
        status: "PAID",
        totalAmount,
        note: note || null,
        items: { create: orderItems },
        payments: {
          create: {
            method: paymentMethod,
            amount: totalAmount,
            status: "SUCCEEDED",
            paidAt: new Date(),
          },
        },
      },
      include: { items: true },
    });

    await tx.shift.update({
      where: { id: Number(shiftId) },
      data: { totalRevenue: { increment: totalAmount } },
    });

    return tx.posOrder.findUnique({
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
      },
    });
  });
}

async function updatePosOrderStatus(id, { status }) {
  return prisma.posOrder.update({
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
    },
  });
}

async function listWarehousePickRequests({ branchIds }) {
  const posWhere = {
    status: "PAID",
    ...(branchIds ? { branchId: { in: branchIds } } : {}),
  };
  const onlineWhere = {
    status: { in: ["CONFIRMED", "PREPARING"] },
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
    ...posOrders.map((order) => ({ type: "pos", ...order })),
    ...onlineOrders.map((order) => ({ type: "online", ...order })),
  ];
}

async function completePosPickRequest(id, { actorId }) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.posOrder.findUnique({
      where: { id: Number(id) },
      include: { items: true },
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

    return tx.posOrder.update({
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
  });
}

async function completeOnlinePickRequest(id, { actorId }) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: Number(id) },
      include: { items: true },
    });
    if (!order) return null;
    if (order.status === "READY_TO_SHIP") return updateOnlineOrderStatus(id, { status: "READY_TO_SHIP", actorId });

    for (const item of order.items) {
      await consumeBranchInventory(tx, {
        branchId: order.branchId,
        item,
        type: "ONLINE_SALE",
        actorId,
        onlineOrderId: order.id,
      });
    }

    await tx.orderStatusHistory.create({
      data: {
        orderId: Number(id),
        oldStatus: order.status,
        newStatus: "READY_TO_SHIP",
        changedBy: Number(actorId),
      },
    });

    return tx.order.update({
      where: { id: Number(id) },
      data: { status: "READY_TO_SHIP", packedAt: new Date(), assignedStaffId: Number(actorId) },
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
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function updateOnlineOrderStatus(id, { status, actorId }) {
  const dateFields = {
    CONFIRMED: "confirmedAt",
    PREPARING: "packedAt",
    READY_TO_SHIP: "packedAt",
    SHIPPING: "shippedAt",
    DELIVERED: "deliveredAt",
    CANCELLED: "cancelledAt",
  };

  return prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({ where: { id: Number(id) }, select: { id: true, status: true } });
    if (!current) return null;

    const data = {
      status,
      assignedStaffId: Number(actorId),
      ...(dateFields[status] ? { [dateFields[status]]: new Date() } : {}),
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

    return tx.order.findUnique({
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
      orders: { select: { id: true, totalAmount: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 3 },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function getBdoSummary({ branchIds }) {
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
  closeShift,
  createFaultyProduct,
  createImportReceipt,
  createPosSale,
  createStocktaking,
  createTransferRequest,
  deriveBranchIds,
  findUserScope,
  getBdoSummary,
  getOverview,
  listCustomers,
  listBranchesByScope,
  listFaultyProducts,
  listImportReceipts,
  listInventory,
  listOnlineOrders,
  listPosOrders,
  listWarehousePickRequests,
  listShifts,
  listSuppliers,
  listStocktakings,
  listTransfers,
  listWarehousesByScope,
  openShift,
  updateOnlineOrderStatus,
  updatePosOrderStatus,
  completeOnlinePickRequest,
  completePosPickRequest,
  updateFaultyProductStatus,
  updateTransferRequestStatus,
};
