import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  PROCUREMENT_REQUEST_WORKBENCH_SELECT,
  PRODUCT_BASIC_SELECT,
  TRANSFER_ITEM_SELECT,
  USER_NAME_EMAIL_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
} from "@/modules/workbench/repository/workbench.selectors.js";
import { notifyRole } from "@/modules/workbench/repository/workbench-shared.repository.js";
import { WORKBENCH_TRANSACTION_OPTIONS } from "../workbench-transaction-options.js";

async function createProcurementInternalTransfer({ procurementRequestId, sourceWarehouseId, actorId, sourcingSnapshot }) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.procurementRequest.findUnique({
      where: { id: Number(procurementRequestId) },
      include: {
        items: { include: { product: { select: PRODUCT_BASIC_SELECT } } },
        warehouse: { include: { branch: true } },
      },
    });

    if (!request) return null;
    if (!["SUPERVISOR_APPROVED", "OPS_REVIEWING"].includes(request.status)) {
      throw { status: 409, code: "INVALID_WORKFLOW_STATE", message: "Yêu cầu này đã được OPS xử lý" };
    }

    const transfer = await tx.transferRequest.create({
      data: {
        procurementRequestId: request.id,
        fromWarehouseId: Number(sourceWarehouseId),
        toWarehouseId: request.warehouseId,
        requestedBy: Number(actorId),
        status: "WAITING_SOURCE_SUPERVISOR",
        note: `Điều phối cho yêu cầu nhập #${request.id}${request.note ? ` · ${request.note}` : ""}`,
        items: {
          create: request.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        },
      },
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        fromWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
        toWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
        requester: { select: USER_NAME_EMAIL_SELECT },
        items: { select: TRANSFER_ITEM_SELECT },
      },
    });

    const procurementRequest = await tx.procurementRequest.update({
      where: { id: request.id },
      data: {
        status: "OPS_REVIEWING",
        opsReviewedBy: Number(actorId),
        opsReviewedAt: new Date(),
        sourcedAt: new Date(),
        sourcingSnapshot,
        sourcingDecision: "INTERNAL_TRANSFER",
        sourcingJustification: `Đã tạo yêu cầu chuyển kho #${transfer.id}`,
      },
      select: PROCUREMENT_REQUEST_WORKBENCH_SELECT,
    });

    await notifyRole(tx, {
      roleName: ROLES.STORE_SUPERVISOR,
      branchId: transfer.fromWarehouse.branch.id,
      entityType: "TRANSFER_REQUEST",
      entityId: transfer.id,
      actionUrl: "/admin/supervisor?section=approvals&view=branch-transfers",
      title: `Yêu cầu chuyển kho #${transfer.id} cần duyệt`,
      message: `OPS chọn ${transfer.fromWarehouse.name} cấp hàng cho ${transfer.toWarehouse.branch.name} theo yêu cầu nhập #${request.id}.`,
    });

    await tx.auditLog.create({
      data: {
        userId: Number(actorId),
        module: "procurement",
        action: "ops.source.selected",
        description: `OPS selected transfer #${transfer.id} for procurement #${request.id}`,
        newValue: { procurementRequestId: request.id, transferRequestId: transfer.id, sourceWarehouseId: Number(sourceWarehouseId) },
      },
    });

    return { procurementRequest, transfer };
  }, WORKBENCH_TRANSACTION_OPTIONS);
}

export { createProcurementInternalTransfer };
