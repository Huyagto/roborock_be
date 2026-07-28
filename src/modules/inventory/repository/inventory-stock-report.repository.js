import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  notifyRole,
  notifyUsers,
} from "@/shared/notifications/operational-notification.repository.js";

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

export {
  listLowStockAlerts,
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
};
