import prisma from "@/config/prisma.js";
import { normalizeOrderCustomer } from "@/modules/workbench/repository/workbench.normalizers.js";
import {
  CUSTOMER_CONTACT_SELECT,
  ONLINE_ORDER_WORKBENCH_SELECT,
  POS_ORDER_WORKBENCH_SELECT,
  PRODUCT_BASIC_SELECT,
  USER_NAME_EMAIL_SELECT,
  USER_NAME_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
} from "@/modules/workbench/repository/workbench.selectors.js";
import {
  ACTIVE_FAULTY_STATUSES,
  ACTIVE_ONLINE_ORDER_STATUSES,
  POS_REVENUE_STATUSES,
} from "@/modules/workbench/repository/workbench.repository.constants.js";
import { decimalToNumber } from "@/modules/workbench/repository/workbench.repository.helpers.js";

async function sendBranchReport({ branchId, summary, note }) {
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
        customer: { select: CUSTOMER_CONTACT_SELECT },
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
        ...normalizeOrderCustomer(order),
        totalAmount: decimalToNumber(order.totalAmount),
      })),
  };
}

export {
  getBodSummary,
  getBranchPerformanceReport,
  getFaultyProductAnalytics,
  getPosOrderInvoice,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listFaultyProductDecisionHistory,
  listLowStockAlerts,
  listProcurementApprovalHistory,
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
  sendBranchReport,
};
