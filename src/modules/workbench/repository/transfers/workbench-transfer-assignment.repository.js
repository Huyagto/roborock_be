import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  IMPORT_RECEIPT_ITEM_SELECT,
  PROCUREMENT_ITEM_SELECT,
  PROCUREMENT_REQUEST_WORKBENCH_SELECT,
  PRODUCT_BASIC_SELECT,
  PRODUCT_WITH_STOCK_PRICING_SELECT,
  SUPPLIER_BASIC_SELECT,
  TRANSFER_ITEM_SELECT,
  USER_NAME_EMAIL_SELECT,
  USER_NAME_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
} from "@/modules/workbench/repository/workbench.selectors.js";
import { notifyUsers } from "@/modules/workbench/repository/workbench-shared.repository.js";
import { WORKBENCH_TRANSACTION_OPTIONS } from "../workbench-transaction-options.js";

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
      rejectionReason: true,
      rejectedAt: true,
      approvedAt: true,
      assignedAt: true,
      procurementRequest: { select: { id: true, status: true, note: true } },
      createdAt: true,
      completedAt: true,
      fromWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
      toWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
      requester: { select: USER_NAME_EMAIL_SELECT },
      approver: { select: USER_NAME_SELECT },
      assignedBySupervisor: { select: USER_NAME_SELECT },
      receiver: { select: USER_NAME_SELECT },
      items: { select: TRANSFER_ITEM_SELECT },
      discrepancies: { orderBy: { createdAt: "desc" } },
      movements: { include: { items: { include: { product: { select: PRODUCT_BASIC_SELECT } } } }, orderBy: { createdAt: "asc" } },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function listEligibleTransferReceivers(branchId) {
  return prisma.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.WAREHOUSE_STAFF },
      branchStaffs: { some: { branchId: Number(branchId) } },
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      profiles: { select: { phone: true }, orderBy: { isDefault: "desc" }, take: 1 },
    },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
  });
}

async function assignTransferReceiver({ transferId, warehouseStaffId, supervisorId }) {
  return prisma.$transaction(async (tx) => {
    const transfer = await tx.transferRequest.findUnique({
      where: { id: Number(transferId) },
      include: {
        fromWarehouse: { include: { branch: true } },
        toWarehouse: { include: { branch: true } },
        receiver: { select: USER_NAME_SELECT },
      },
    });
    if (!transfer) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Transfer not found" };
    if (!["IN_TRANSIT", "DESTINATION_RECEIVING"].includes(transfer.status)) {
      throw { status: 409, code: "INVALID_WORKFLOW_STATE", message: "Transfer is not waiting for a destination receiver" };
    }

    const warehouseStaff = await tx.user.findFirst({
      where: {
        id: Number(warehouseStaffId),
        status: "ACTIVE",
        role: { name: ROLES.WAREHOUSE_STAFF },
        branchStaffs: { some: { branchId: transfer.toWarehouse.branchId } },
      },
      select: USER_NAME_EMAIL_SELECT,
    });
    if (!warehouseStaff) {
      throw { status: 400, code: "INVALID_RECEIVING_WAREHOUSE_STAFF", message: "Warehouse staff must be active and belong to the receiving branch" };
    }

    const previousReceiver = transfer.receiver;
    const assignedAt = new Date();
    const updated = await tx.transferRequest.update({
      where: { id: transfer.id },
      data: {
        receivedBy: warehouseStaff.id,
        assignedBySupervisorId: Number(supervisorId),
        assignedAt,
        status: "DESTINATION_RECEIVING",
        version: { increment: 1 },
      },
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        assignedAt: true,
        fromWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
        toWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
        requester: { select: USER_NAME_EMAIL_SELECT },
        approver: { select: USER_NAME_SELECT },
        assignedBySupervisor: { select: USER_NAME_SELECT },
        receiver: { select: USER_NAME_EMAIL_SELECT },
        items: { select: TRANSFER_ITEM_SELECT },
        discrepancies: { orderBy: { createdAt: "desc" } },
        movements: { include: { items: { include: { product: { select: PRODUCT_BASIC_SELECT } } } }, orderBy: { createdAt: "asc" } },
      },
    });

    await notifyUsers(tx, [warehouseStaff], {
      title: `Bạn được phân công nhận transfer #${transfer.id}`,
      message: `Bạn được phân công nhận và kiểm tra lô hàng #${transfer.id} từ ${transfer.fromWarehouse.branch.name}.`,
      entityType: "TRANSFER_REQUEST",
      entityId: transfer.id,
      actionUrl: "/staff/warehouse-staff?section=inboundQueue",
      metadata: { transferId: transfer.id, receivingBranchId: transfer.toWarehouse.branchId },
    });

    await tx.auditLog.create({
      data: {
        userId: Number(supervisorId),
        module: "transfer",
        action: previousReceiver ? "transfer.receiver_reassigned" : "transfer.assign_receiver",
        description: `Assigned transfer #${transfer.id} receiver to user #${warehouseStaff.id}`,
        oldValue: { status: transfer.status, receivingWarehouseStaffId: previousReceiver?.id || null },
        newValue: {
          status: "DESTINATION_RECEIVING",
          receivingWarehouseStaffId: warehouseStaff.id,
          assignedBySupervisorId: Number(supervisorId),
          fromBranchId: transfer.fromWarehouse.branchId,
          toBranchId: transfer.toWarehouse.branchId,
        },
      },
    });
    return updated;
  }, WORKBENCH_TRANSACTION_OPTIONS);
}

export {
  assignTransferReceiver,
  listEligibleTransferReceivers,
  listTransfers,
};
