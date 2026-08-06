import prisma from "@/config/prisma.js";
import {
  ACTIVE_FAULTY_STATUSES,
  ACTIVE_ONLINE_ORDER_STATUSES,
  POS_REVENUE_STATUSES,
} from "@/modules/reporting/domain/reporting.constants.js";
import {
  decimalToNumber,
} from "@/modules/reporting/domain/reporting.normalizers.js";

async function getStaffSalesReport({ branchIds, branchId, limit = 20 }) {
  const effectiveBranchIds = branchId ? [Number(branchId)] : branchIds;
  const orders = await prisma.posOrder.findMany({
    where: {
      ...(effectiveBranchIds ? { branchId: { in: effectiveBranchIds } } : {}),
      status: { in: POS_REVENUE_STATUSES },
    },
    select: {
      id: true,
      totalAmount: true,
      status: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      staff: { select: { id: true, fullName: true, email: true } },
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
        where: { status: { in: POS_REVENUE_STATUSES } },
        select: { id: true, totalAmount: true },
      },
      orders: {
        where: {
          status: { not: "CANCELLED" },
          payments: { some: { status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } } },
        },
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
    pendingOnlineOrders: branch.orders.filter((order) => ACTIVE_ONLINE_ORDER_STATUSES.includes(order.status)).length,
    faultyCases: branch.warehouses.flatMap((warehouse) => warehouse.faultyProducts).length,
    openFaultyCases: branch.warehouses.flatMap((warehouse) => warehouse.faultyProducts).filter((item) => ACTIVE_FAULTY_STATUSES.includes(item.status)).length,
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
    },
    orderBy: { updatedAt: "asc" },
    take: Number(limit) * 4,
  });

  const movements = inventories.length
    ? await prisma.inventoryTransaction.findMany({
        where: {
          OR: inventories.map((inventory) => ({
            warehouseId: Number(inventory.warehouse.id),
            productId: Number(inventory.product.id),
          })),
        },
        select: { warehouseId: true, productId: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const latestMovementByInventory = new Map();
  movements.forEach((movement) => {
    const key = `${movement.warehouseId}:${movement.productId}`;
    if (!latestMovementByInventory.has(key)) latestMovementByInventory.set(key, movement.createdAt);
  });

  const now = Date.now();
  return inventories
    .map((inventory) => {
      const movementKey = `${inventory.warehouse.id}:${inventory.product.id}`;
      const lastMovementAt = latestMovementByInventory.get(movementKey) || inventory.updatedAt;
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

export {
  getBranchPerformanceReport,
  getFaultyProductAnalytics,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
};
