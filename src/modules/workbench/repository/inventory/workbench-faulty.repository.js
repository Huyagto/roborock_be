import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  notifyRole,
  notifyUsers,
} from "@/modules/workbench/repository/workbench-shared.repository.js";

async function listFaultyProducts({ branchIds, status, warehouseReplacementOnly = false }) {
  return prisma.faultyProduct.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(status ? { status } : {}),
      ...(warehouseReplacementOnly ? { OR: [
        { afterSalesCaseId: null },
        { status: { not: "PENDING" } },
        { afterSalesCase: { status: "REPLACEMENT_APPROVED", approvedBy: { not: null }, approvedAt: { not: null } } },
      ] } : {}),
    },
    select: {
      id: true,
      afterSalesCaseId: true,
      quantity: true,
      reason: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true, thumbnail: true } },
      reporter: { select: { id: true, fullName: true } },
      resolver: { select: { id: true, fullName: true } },
      afterSalesCase: { select: { id: true, code: true, status: true, approvedBy: true, approvedAt: true, receivedCondition: true, inspectionChecklist: true, selectedFaultCodes: true, inspectionResult: true, inspectionNote: true, inspectedAt: true } },
      diagnostics: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          issue: true,
          actionTaken: true,
          status: true,
          createdAt: true,
          technician: { select: { id: true, fullName: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function updateFaultyProductStatus(id, { status, resolvedBy, receivedByWarehouse = false }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.faultyProduct.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        status: true,
        reportedBy: true,
        warehouseId: true,
        productId: true,
        quantity: true,
        afterSalesCase: { select: { id: true, code: true, status: true, customerId: true, assignedTechId: true } },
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
        afterSalesCaseId: true,
        quantity: true,
        reason: true,
        status: true,
        createdAt: true,
        resolvedAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        product: { select: { id: true, name: true, sku: true, thumbnail: true } },
        reporter: { select: { id: true, fullName: true } },
        resolver: { select: { id: true, fullName: true } },
        afterSalesCase: { select: { id: true, code: true, receivedCondition: true, inspectionChecklist: true, selectedFaultCodes: true, inspectionResult: true, inspectionNote: true, inspectedAt: true } },
      },
    });
    if (receivedByWarehouse) {
      const moved = await tx.inventory.updateMany({
        where: { warehouseId: current.warehouseId, productId: current.productId, availableQuantity: { gte: current.quantity } },
        data: { availableQuantity: { decrement: current.quantity }, faultyQuantity: { increment: current.quantity } },
      });
      if (moved.count !== 1) throw { status: 409, code: "INSUFFICIENT_MAIN_STOCK", message: "Main warehouse stock is insufficient to move this quantity into faulty stock" };
      await tx.inventoryTransaction.create({ data: { warehouseId: current.warehouseId, productId: current.productId, type: "CUSTOMER_RETURN_RECEIPT", quantity: current.quantity, faultyProductId: current.id, createdBy: Number(resolvedBy) } });
      if (current.afterSalesCase) {
        await tx.afterSalesHistory.create({ data: { caseId: current.afterSalesCase.id, fromStatus: current.afterSalesCase.status, toStatus: current.afterSalesCase.status, changedBy: Number(resolvedBy), note: "Warehouse confirmed receipt of faulty product from Technical", metadata: { faultyProductId: current.id, warehouseId: current.warehouseId, quantity: current.quantity } } });
        const notifications = [
          current.afterSalesCase.assignedTechId ? { userId: current.afterSalesCase.assignedTechId, title: "Warehouse đã nhận hàng lỗi", message: `${current.afterSalesCase.code} đã được Warehouse xác nhận tiếp nhận vào kho lỗi`, entityType: "AFTER_SALES_CASE", entityId: current.afterSalesCase.id, actionUrl: "/staff/tech-staff?section=workflowCenter&domain=afterSales" } : null,
          { userId: current.afterSalesCase.customerId, title: "Sản phẩm đã được chuyển vào kho xử lý", message: `${current.afterSalesCase.code} đã được Warehouse tiếp nhận và đang tiếp tục quy trình xử lý`, entityType: "AFTER_SALES_CASE", entityId: current.afterSalesCase.id, actionUrl: `/support/after-sales?id=${current.afterSalesCase.id}` },
        ].filter(Boolean);
        await tx.notification.createMany({ data: notifications });
      }
    }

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

export {
  createFaultyProduct,
  listFaultyProducts,
  updateFaultyProductStatus,
};
