import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { notifyRole } from "@/modules/workbench/repository/workbench-shared.repository.js";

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
  const result = await prisma.$transaction(async (tx) => {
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
  return result;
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
      where: { id: current.id, version: current.version },
      data: {
        status,
        version: { increment: 1 },
        note: note !== undefined ? note || null : undefined,
        confirmedBy: status === "CONFIRMED" ? Number(actorId) : current.confirmedBy,
        confirmedAt: status === "CONFIRMED" ? new Date() : current.confirmedAt,
        submittedAt: status === "SUBMITTED" ? new Date() : current.submittedAt,
        reviewedBy: ["STORE_REVIEWING", "CONFIRMED", "RECOUNT_REQUIRED", "REJECTED"].includes(status) ? Number(actorId) : current.reviewedBy,
        reviewedAt: ["STORE_REVIEWING", "CONFIRMED", "RECOUNT_REQUIRED", "REJECTED"].includes(status) ? new Date() : current.reviewedAt,
        postedBy: status === "POSTED" ? Number(actorId) : current.postedBy,
        postedAt: status === "POSTED" ? new Date() : current.postedAt,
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

    if (status === "POSTED") {
      const shortageItems = [];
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
        if (delta < 0) shortageItems.push({
          productId: item.product.id,
          systemQuantitySnapshot: Number(item.systemQuantity),
          actualQuantitySnapshot: Number(item.actualQuantity),
          requestedQuantity: Math.abs(delta),
          approvedQuantity: Math.abs(delta),
        });
      }

      if (shortageItems.length) {
        const shortage = await tx.stockShortageRequest.create({
          data: {
            code: `SR-ST-${current.id}-${Date.now()}`,
            branchId: current.warehouse.branchId,
            warehouseId: current.warehouseId,
            sourceType: "STOCKTAKING",
            status: "STORE_APPROVED",
            priority: "HIGH",
            requestedBy: current.createdBy,
            storeApprovedBy: Number(actorId),
            approvedAt: new Date(),
            reason: `Chênh lệch thiếu từ kiểm kê #${current.id}`,
            items: { create: shortageItems },
            history: { create: { toStatus: "STORE_APPROVED", changedBy: Number(actorId), note: "Tự động tạo sau khi Supervisor xác nhận kiểm kê thiếu" } },
          },
        });
        for (const item of shortageItems) {
          await tx.inventoryAlert.create({
            data: {
              warehouseId: current.warehouseId,
              productId: item.productId,
              shortageRequestId: shortage.id,
              type: "STOCKTAKE_SHORTAGE",
              status: "LINKED_TO_REQUEST",
              detectedQuantity: item.actualQuantitySnapshot,
              threshold: item.systemQuantitySnapshot,
            },
          });
        }
        await notifyRole(tx, {
          roleName: ROLES.OPERATIONS_MANAGER,
          title: `Chi nhánh thiếu hàng sau kiểm kê ${shortage.code}`,
          message: `${current.warehouse.branch.name} có ${shortageItems.length} mặt hàng thiếu, cần Operations tìm nguồn điều chuyển hoặc trình nhập NCC.`,
        });
      }
    }

    return updated;
  });
}

export {
  createStocktaking,
  listStocktakings,
  updateStocktakingStatus,
};
