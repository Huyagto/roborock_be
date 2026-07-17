import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { proposeCustomerOrderAllocations } from "@/modules/inventory-workflows/service/allocation.service.js";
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
import { notifyRole, notifyUsers } from "@/modules/workbench/repository/workbench-shared.repository.js";

const WORKBENCH_TRANSACTION_OPTIONS = {
  isolationLevel: "Serializable",
  maxWait: 10000,
  timeout: 30000,
};

async function listInventory({ branchIds, warehouseId, search }) {
  const rows = await prisma.inventory.findMany({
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
      reservedQuantity: true,
      inTransitQuantity: true,
      faultyQuantity: true,
      updatedAt: true,
      warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
      product: { select: PRODUCT_WITH_STOCK_PRICING_SELECT },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 120,
  });

  return rows.map((row) => {
    const availableQuantity = Math.max(Number(row.availableQuantity || 0), 0);
    const reservedQuantity = Math.max(Number(row.reservedQuantity || 0), 0);
    return {
      ...row,
      sellableQuantity: Math.min(
        availableQuantity,
        Math.max(availableQuantity - reservedQuantity, 0),
      ),
    };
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

async function createTransferRequest({ requestedBy, fromWarehouseId, toWarehouseId, note, items }) {
  const result = await prisma.$transaction(async (tx) => {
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
        fromWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
        toWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
        requester: { select: USER_NAME_EMAIL_SELECT },
        items: { select: TRANSFER_ITEM_SELECT },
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
  return result;
}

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
      warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
      product: { select: PRODUCT_BASIC_SELECT },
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

async function updateTransferRequestStatus(id, { status, actorId, items = [], note, idempotencyKey }) {
  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.transferRequest.findUnique({
      where: { id: Number(id) },
      include: {
        items: true,
        fromWarehouse: { include: { branch: true } },
        toWarehouse: { include: { branch: true } },
      },
    });

    if (!request) return null;
    if (status === "COMPLETED" && request.status === "COMPLETED") return request;
    if (status === "WAITING_SOURCE_WAREHOUSE" && request.status !== "WAITING_SOURCE_SUPERVISOR") {
      throw { status: 409, code: "INVALID_WORKFLOW_STATE", message: "Transfer is no longer waiting for source supervisor" };
    }
    if (status === "IN_TRANSIT" && !["WAITING_SOURCE_WAREHOUSE", "DISPATCHED"].includes(request.status)) {
      throw { status: 409, code: "INVALID_WORKFLOW_STATE", message: "Transfer is not ready for outbound confirmation" };
    }
    if (["PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "COMPLETED"].includes(status) && !["DESTINATION_RECEIVING", "PARTIALLY_RECEIVED"].includes(request.status)) {
      throw { status: 409, code: "INVALID_WORKFLOW_STATE", message: "Transfer must be assigned by the receiving supervisor before receipt" };
    }
    if (idempotencyKey && ["IN_TRANSIT", "PARTIALLY_DISPATCHED", "DISPATCHED", "PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "COMPLETED"].includes(status)) {
      const previous = await tx.transferMovement.findUnique({ where: { idempotencyKey } });
      if (previous) return request;
    }

    const data = { status };
    if (["APPROVED", "WAITING_SOURCE_WAREHOUSE"].includes(status)) {
      data.approvedBy = Number(actorId);
      data.approvedAt = new Date();
    }
    if (status === "REJECTED") {
      data.rejectedBy = Number(actorId);
      data.rejectedAt = new Date();
      data.rejectionReason = note;
    }
    if (status === "DISPATCHED") {
      data.dispatchedBy = Number(actorId);
      data.dispatchedAt = new Date();
    }
    if (status === "COMPLETED") {
      data.receivedBy = Number(actorId);
      data.receivedAt = new Date();
      data.completedAt = new Date();
    }

    if (["APPROVED", "WAITING_SOURCE_WAREHOUSE"].includes(status)) {
      for (const item of request.items) {
        const inventory = await tx.inventory.findUnique({
          where: { uq_inventories_wh_prod: { warehouseId: request.fromWarehouseId, productId: item.productId } },
        });
        const availableQuantity = Number(inventory?.availableQuantity || 0);
        const reservedQuantity = Number(inventory?.reservedQuantity || 0);
        const transferable = availableQuantity - reservedQuantity;
        if (!inventory || availableQuantity < 0 || reservedQuantity < 0 || reservedQuantity > availableQuantity) {
          throw { status: 409, code: "INVALID_INVENTORY_RESERVATION", message: "Source inventory reservation data is inconsistent" };
        }
        if (transferable < Number(item.quantity)) {
          throw { status: 409, code: "INSUFFICIENT_SOURCE_INVENTORY", message: "Source warehouse no longer has sufficient available inventory" };
        }
        const reserved = await tx.inventory.updateMany({
          where: {
            id: inventory.id,
            reservedQuantity,
            availableQuantity: { gte: reservedQuantity + Number(item.quantity) },
          },
          data: { reservedQuantity: { increment: item.quantity } },
        });
        if (reserved.count !== 1) {
          throw { status: 409, code: "INVENTORY_WRITE_CONFLICT", message: "Source inventory changed while reserving transfer stock" };
        }
        await tx.transferRequestItem.update({ where: { id: item.id }, data: { approvedQuantity: item.quantity, committedQuantity: item.quantity } });
      }
    }
    if (status === "IN_TRANSIT" && request.status === "WAITING_SOURCE_WAREHOUSE") {
      const movement = await tx.transferMovement.create({ data: { transferRequestId: request.id, type: "DISPATCH", idempotencyKey: idempotencyKey || `TD-${request.id}-${Date.now()}`, actorId: Number(actorId), note } });
      for (const item of request.items) {
        const inventory = await tx.inventory.findUnique({ where: { uq_inventories_wh_prod: { warehouseId: request.fromWarehouseId, productId: item.productId } } });
        const quantity = Number(item.approvedQuantity || item.quantity);
        if (!inventory || Number(inventory.availableQuantity) < quantity || Number(inventory.reservedQuantity) < quantity) {
          throw { status: 409, code: "INSUFFICIENT_SOURCE_INVENTORY", message: "Source inventory changed before outbound confirmation" };
        }
        const inventoryChanged = await tx.inventory.updateMany({ where: { id: inventory.id, availableQuantity: { gte: quantity }, reservedQuantity: { gte: quantity } }, data: { availableQuantity: { decrement: quantity }, reservedQuantity: { decrement: quantity }, inTransitQuantity: { increment: quantity } } });
        const itemChanged = await tx.transferRequestItem.updateMany({ where: { id: item.id, committedQuantity: { gte: quantity } }, data: { dispatchedQuantity: { increment: quantity }, committedQuantity: { decrement: quantity } } });
        if (inventoryChanged.count !== 1 || itemChanged.count !== 1) throw { status: 409, code: "INSUFFICIENT_SOURCE_INVENTORY", message: "Source inventory changed before outbound confirmation" };
        await tx.transferMovementItem.create({ data: { movementId: movement.id, productId: item.productId, quantity } });
        await tx.inventoryTransaction.create({ data: { warehouseId: request.fromWarehouseId, productId: item.productId, type: "TRANSFER_OUT", quantity, transferRequestId: request.id, createdBy: Number(actorId) } });
      }
      data.dispatchedBy = Number(actorId);
      data.dispatchedAt = new Date();
    }
    if (["PARTIALLY_DISPATCHED", "DISPATCHED"].includes(status)) {
      const movement = await tx.transferMovement.create({ data: { transferRequestId: request.id, type: "DISPATCH", idempotencyKey: idempotencyKey || `TD-${request.id}-${Date.now()}`, actorId: Number(actorId), note } });
      for (const item of request.items) {
        const remaining = Math.max(0, Number(item.approvedQuantity || item.quantity) - Number(item.dispatchedQuantity));
        const quantity = Number(items.find((row) => Number(row.productId) === item.productId)?.quantity ?? remaining);
        if (quantity < 0 || quantity > remaining) throw { status: 409, code: "TRANSFER_DISPATCH_EXCEEDS_REMAINING", message: "Dispatch quantity exceeds approved remaining quantity" };
        if (!quantity) continue;
        const inventoryChanged = await tx.inventory.updateMany({ where: { warehouseId: request.fromWarehouseId, productId: item.productId, availableQuantity: { gte: quantity }, reservedQuantity: { gte: quantity } }, data: { availableQuantity: { decrement: quantity }, reservedQuantity: { decrement: quantity }, inTransitQuantity: { increment: quantity } } });
        const itemChanged = await tx.transferRequestItem.updateMany({ where: { id: item.id, committedQuantity: { gte: quantity } }, data: { dispatchedQuantity: { increment: quantity }, committedQuantity: { decrement: quantity } } });
        if (inventoryChanged.count !== 1 || itemChanged.count !== 1) throw { status: 409, code: "INSUFFICIENT_SOURCE_INVENTORY", message: "Source inventory changed before outbound confirmation" };
        await tx.transferMovementItem.create({ data: { movementId: movement.id, productId: item.productId, quantity } });
        await tx.inventoryTransaction.create({ data: { warehouseId: request.fromWarehouseId, productId: item.productId, type: "TRANSFER_OUT", quantity, transferRequestId: request.id, createdBy: Number(actorId) } });
      }
    }
    if (["PARTIALLY_RECEIVED", "COMPLETED"].includes(status)) {
      const movement = await tx.transferMovement.create({ data: { transferRequestId: request.id, type: "RECEIPT", idempotencyKey: idempotencyKey || `TR-${request.id}-${Date.now()}`, actorId: Number(actorId), note } });
      for (const item of request.items) {
        const input = items.find((row) => Number(row.productId) === item.productId);
        const remaining = Math.max(0, Number(item.dispatchedQuantity) - Number(item.receivedQuantity) - Number(item.missingQuantity));
        const received = Number(input?.quantity ?? remaining);
        const damaged = Number(input?.damagedQuantity || 0);
        const missing = 0;
        if (received < 0 || damaged > received || received + missing > remaining) throw { status: 409, code: "TRANSFER_RECEIPT_EXCEEDS_IN_TRANSIT", message: "Receipt and missing quantities exceed in-transit remaining quantity" };
        if (status === "COMPLETED" && received !== remaining) throw { status: 409, code: "TRANSFER_REMAINING_NOT_RECEIVED", message: "Use partial receipt or discrepancy before completing transfer" };
        const accepted = Math.max(0, received - damaged);
        await tx.inventory.upsert({ where: { uq_inventories_wh_prod: { warehouseId: request.toWarehouseId, productId: item.productId } }, update: { availableQuantity: { increment: accepted }, faultyQuantity: { increment: damaged } }, create: { warehouseId: request.toWarehouseId, productId: item.productId, availableQuantity: accepted, faultyQuantity: damaged } });
        await tx.inventory.update({ where: { uq_inventories_wh_prod: { warehouseId: request.fromWarehouseId, productId: item.productId } }, data: { inTransitQuantity: { decrement: received + missing } } });
        await tx.transferRequestItem.update({ where: { id: item.id }, data: { receivedQuantity: { increment: received }, damagedQuantity: { increment: damaged }, missingQuantity: { increment: missing }, discrepancyNote: input?.discrepancyNote || (received !== remaining ? note : undefined) } });
        await tx.transferMovementItem.create({ data: { movementId: movement.id, productId: item.productId, quantity: received, damagedQuantity: damaged, missingQuantity: missing } });
        if (accepted) await tx.inventoryTransaction.create({ data: { warehouseId: request.toWarehouseId, productId: item.productId, type: "TRANSFER_IN", quantity: accepted, transferRequestId: request.id, createdBy: Number(actorId) } });
        if (accepted) await proposeCustomerOrderAllocations(tx, { warehouseId: request.toWarehouseId, productId: item.productId, quantity: accepted, sourceType: "TRANSFER_RECEIPT", sourceId: movement.id });
      }
    }

    if (status === "DISCREPANCY_REPORTED") {
      await tx.transferDiscrepancy.create({
        data: {
          transferRequestId: request.id,
          reportedBy: Number(actorId),
          reason: note || "Receiving quantity differs from dispatched quantity",
          itemSnapshot: items.length ? items : request.items.map((item) => ({ productId: item.productId, dispatchedQuantity: item.dispatchedQuantity, receivedQuantity: item.receivedQuantity, damagedQuantity: item.damagedQuantity, missingQuantity: item.missingQuantity })),
        },
      });
    }

    if (status === "CANCELLED" && ["APPROVED", "SOURCE_WAREHOUSE_PICKING", "WAITING_SOURCE_WAREHOUSE"].includes(request.status)) {
      for (const item of request.items) {
        const release = Math.max(0, Number(item.committedQuantity || 0));
        if (!release) continue;
        const released = await tx.inventory.updateMany({ where: { warehouseId: request.fromWarehouseId, productId: item.productId, reservedQuantity: { gte: release } }, data: { reservedQuantity: { decrement: release } } });
        if (released.count !== 1) throw { status: 409, code: "INVALID_INVENTORY_RESERVATION", message: "Transfer reservation is missing or has already been released" };
        await tx.transferRequestItem.update({ where: { id: item.id }, data: { committedQuantity: 0 } });
      }
    }

    const updated = await tx.transferRequest.update({
      where: { id: Number(id) },
      data: { ...data, version: { increment: 1 } },
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        completedAt: true,
        rejectionReason: true,
        rejectedAt: true,
        approvedAt: true,
        assignedAt: true,
        procurementRequest: { select: { id: true, status: true } },
        fromWarehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        toWarehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        requester: { select: { id: true, fullName: true, email: true } },
        approver: { select: { id: true, fullName: true } },
        assignedBySupervisor: { select: { id: true, fullName: true } },
        receiver: { select: { id: true, fullName: true } },
        items: { select: { id: true, quantity: true, approvedQuantity: true, dispatchedQuantity: true, receivedQuantity: true, damagedQuantity: true, missingQuantity: true, product: { select: { id: true, name: true, sku: true } } } },
      },
    });


    if (status === "WAITING_SOURCE_WAREHOUSE") {
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: request.fromWarehouse.branchId,
        title: `Transfer #${request.id} ready for outbound`,
        message: `Source supervisor approved transfer #${request.id}. Confirm outbound after checking physical stock.`,
        entityType: "TRANSFER_REQUEST",
        entityId: request.id,
        actionUrl: "/staff/warehouse-staff?section=outboundQueue",
      });
    }

    if (status === "IN_TRANSIT" && request.status === "WAITING_SOURCE_WAREHOUSE") {
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: request.toWarehouse.branchId,
        title: `Lô hàng #${request.id} đã sẵn sàng nhận`,
        message: `Lô hàng #${request.id} đã sẵn sàng nhận. Vui lòng phân công nhân viên kho kiểm tra và xác nhận.`,
        entityType: "TRANSFER_REQUEST",
        entityId: request.id,
        actionUrl: "/admin/supervisor?section=approvals&view=branch-transfers",
      });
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
      if (request.procurementRequestId) {
        await tx.procurementRequest.update({
          where: { id: request.procurementRequestId },
          data: { status: "OPS_REVIEWING", opsReviewedAt: new Date() },
        });
        await notifyRole(tx, {
          roleName: ROLES.OPERATIONS_MANAGER,
          title: `Transfer #${request.id} rejected by source branch`,
          message: note || "Select another source or send the procurement request to BOD.",
          entityType: "PROCUREMENT_REQUEST",
          entityId: request.procurementRequestId,
          actionUrl: "/admin/operations?view=transfer-progress",
        });
      }
    }

    if (status === "COMPLETED") {
      if (request.procurementRequestId) {
        await tx.procurementRequest.update({
          where: { id: request.procurementRequestId },
          data: { status: "COMPLETED", completedAt: new Date() },
        });
      }
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: request.toWarehouse.branchId,
        title: `Transfer #${request.id} đã hoàn tất`,
        message: `Hàng từ ${request.fromWarehouse.branch.name} đã được ghi nhận về ${request.toWarehouse.branch.name}.`,
      });
    }

    if (status === "DISCREPANCY_REPORTED") {
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: request.toWarehouse.branchId,
        title: `Lô hàng #${request.id} có vấn đề khi nhận`,
        message: note || "Warehouse đã báo chênh lệch khi nhận hàng.",
        entityType: "TRANSFER_REQUEST",
        entityId: request.id,
        actionUrl: "/admin/supervisor?section=approvals&view=branch-transfers",
      });
    }

    await tx.auditLog.create({
      data: {
        userId: Number(actorId),
        module: "transfer",
        action: status === "REJECTED"
          ? "transfer.reject"
          : status === "IN_TRANSIT"
            ? "transfer.outbound_confirmed"
            : status === "COMPLETED"
              ? "transfer.receipt_confirmed"
              : status === "DISCREPANCY_REPORTED"
                ? "transfer.receipt_issue_reported"
                : `transfer.${String(status).toLowerCase()}`,
        description: `Transfer #${request.id}: ${request.status} -> ${status}`,
        oldValue: { status: request.status },
        newValue: { status, note: note || null },
      },
    });

    return updated;
  }, WORKBENCH_TRANSACTION_OPTIONS);
  return result;
}

async function listImportReceipts({ branchIds }) {
  return prisma.importReceipt.findMany({
    where: branchIds ? { warehouse: { branchId: { in: branchIds } } } : {},
    select: {
      id: true,
      note: true,
      createdAt: true,
      warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
      supplier: { select: { id: true, name: true } },
      creator: { select: { id: true, fullName: true } },
      items: { select: IMPORT_RECEIPT_ITEM_SELECT },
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

async function listProcurementRequests({ branchIds, status }) {
  return prisma.procurementRequest.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(status ? { status } : {}),
    },
    select: PROCUREMENT_REQUEST_WORKBENCH_SELECT,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

async function resolveTransferDiscrepancy({ transferId, discrepancyId, resolvedBy, resolutionType, resolution, items }) {
  return prisma.$transaction(async (tx) => {
    const discrepancy = await tx.transferDiscrepancy.findFirst({
      where: { id: Number(discrepancyId), transferRequestId: Number(transferId), status: "OPEN" },
      include: { transfer: { include: { items: true } } },
    });
    if (!discrepancy) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Open transfer discrepancy not found" };
    const snapshot = Array.isArray(discrepancy.itemSnapshot) ? discrepancy.itemSnapshot : [];
    const required = discrepancy.transfer.items.map((line) => ({ productId: line.productId, missingQuantity: Math.max(0, Number(snapshot.find((row) => Number(row.productId) === line.productId)?.missingQuantity ?? line.missingQuantity ?? 0)) })).filter((line) => line.missingQuantity > 0);
    if (new Set(items.map((item) => Number(item.productId))).size !== items.length || required.length !== items.length || required.some((line) => Number(items.find((item) => Number(item.productId) === line.productId)?.quantity || 0) !== line.missingQuantity)) {
      throw { status: 409, code: "TRANSFER_RESOLUTION_INCOMPLETE", message: "Resolution must cover every missing transfer unit exactly once" };
    }
    for (const input of items) {
      const line = discrepancy.transfer.items.find((row) => row.productId === Number(input.productId));
      const snap = snapshot.find((row) => Number(row.productId) === Number(input.productId));
      const unresolvedMissing = Math.max(0, Number(snap?.missingQuantity ?? line?.missingQuantity ?? 0));
      if (!line || Number(input.quantity) > unresolvedMissing) throw { status: 409, code: "TRANSFER_RESOLUTION_EXCEEDS_MISSING", message: "Resolution quantity exceeds reported missing quantity" };
      const destination = resolutionType === "RETURN_TO_SOURCE" ? discrepancy.transfer.fromWarehouseId : discrepancy.transfer.toWarehouseId;
      if (resolutionType !== "WRITE_OFF_LOSS") {
        await tx.inventory.upsert({
          where: { uq_inventories_wh_prod: { warehouseId: destination, productId: line.productId } },
          update: { availableQuantity: { increment: Number(input.quantity) } },
          create: { warehouseId: destination, productId: line.productId, availableQuantity: Number(input.quantity) },
        });
      }
      await tx.inventoryTransaction.create({ data: {
        warehouseId: destination,
        productId: line.productId,
        type: resolutionType === "WRITE_OFF_LOSS" ? "TRANSFER_LOSS" : resolutionType === "RETURN_TO_SOURCE" ? "TRANSFER_RETURN" : "TRANSFER_FOUND",
        quantity: Number(input.quantity),
        transferRequestId: Number(transferId),
        createdBy: Number(resolvedBy),
      } });
    }
    const updated = await tx.transferDiscrepancy.update({
      where: { id: discrepancy.id },
      data: { status: "RESOLVED", resolvedBy: Number(resolvedBy), resolutionType, resolutionItems: items, resolution, resolvedAt: new Date() },
    });
    const remaining = await tx.transferDiscrepancy.count({ where: { transferRequestId: Number(transferId), status: "OPEN" } });
    if (!remaining) await tx.transferRequest.update({ where: { id: Number(transferId) }, data: { status: "COMPLETED", completedAt: new Date(), version: { increment: 1 } } });
    return updated;
  });
  return result;
}

async function listInventoryAllocations({ branchIds, status = "PROPOSED" }) {
  return prisma.inventoryAllocation.findMany({
    where: { status, ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}) },
    include: { warehouse: { include: { branch: true } }, product: true, orderItem: { include: { order: { include: { customer: { select: { id: true, fullName: true } } } } } } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
}

async function actOnInventoryAllocation({ id, actorId, action, note, branchIds }) {
  return prisma.$transaction(async (tx) => {
    const allocation = await tx.inventoryAllocation.findFirst({ where: { id: Number(id), status: "PROPOSED", ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}) } });
    if (!allocation) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Proposed allocation not found" };
    if (action === "CONFIRM") {
      const inventory = await tx.inventory.findUnique({ where: { uq_inventories_wh_prod: { warehouseId: allocation.warehouseId, productId: allocation.productId } } });
      const availableQuantity = Number(inventory?.availableQuantity || 0);
      const reservedQuantity = Number(inventory?.reservedQuantity || 0);
      if (!inventory || availableQuantity < 0 || reservedQuantity < 0 || reservedQuantity > availableQuantity) {
        throw { status: 409, code: "INVALID_INVENTORY_RESERVATION", message: "Inventory reservation data is inconsistent" };
      }
      const reserved = await tx.inventory.updateMany({
        where: { id: inventory.id, reservedQuantity, availableQuantity: { gte: reservedQuantity + Number(allocation.quantity) } },
        data: { reservedQuantity: { increment: allocation.quantity } },
      });
      if (reserved.count !== 1) throw { status: 409, code: "INSUFFICIENT_INVENTORY", message: "Inventory changed while confirming allocation" };
      await tx.orderItem.update({ where: { id: allocation.orderItemId }, data: { proposedQuantity: { decrement: allocation.quantity }, allocatedQuantity: { increment: allocation.quantity } } });
      return tx.inventoryAllocation.update({ where: { id: allocation.id }, data: { status: "CONFIRMED", confirmedBy: Number(actorId), confirmedAt: new Date(), note } });
    }
    await tx.orderItem.update({ where: { id: allocation.orderItemId }, data: { proposedQuantity: { decrement: allocation.quantity } } });
    return tx.inventoryAllocation.update({ where: { id: allocation.id }, data: { status: "CANCELLED", cancelledBy: Number(actorId), cancelledAt: new Date(), note } });
  });
}

async function buildProcurementSourcingSnapshot(productIds, destinationWarehouseId) {
  const rows = await prisma.inventory.findMany({
    where: { productId: { in: productIds.map(Number) }, warehouseId: { not: Number(destinationWarehouseId) } },
    select: { warehouseId: true, productId: true, availableQuantity: true, reservedQuantity: true, warehouse: { select: { name: true, branch: { select: { id: true, name: true } } } } },
    orderBy: [{ productId: "asc" }, { availableQuantity: "desc" }],
  });
  return {
    capturedAt: new Date().toISOString(),
    destinationWarehouseId: Number(destinationWarehouseId),
    availability: rows.map((row) => ({ ...row, transferableQuantity: Math.max(0, row.availableQuantity - row.reservedQuantity) })),
  };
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
        opsReviewedBy: ["OPS_REVIEWING", "WAITING_BOD_APPROVAL"].includes(status) ? Number(actorId || requestedBy) : null,
        opsReviewedAt: ["OPS_REVIEWING", "WAITING_BOD_APPROVAL"].includes(status) ? new Date() : null,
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
        warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
        supplier: { select: SUPPLIER_BASIC_SELECT },
        requester: { select: { id: true, fullName: true } },
        items: { select: PROCUREMENT_ITEM_SELECT },
      },
    });

    if (status === "PENDING_SUPERVISOR_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: request.warehouse.branch.id,
        entityType: "PROCUREMENT_REQUEST",
        entityId: request.id,
        actionUrl: "/admin/supervisor?section=approvals",
        title: `Procurement request #${request.id}`,
        message: `${request.requester?.fullName || "Warehouse"} requested stock for ${request.warehouse.branch.name}. Supervisor approval is required.`,
      });
    }

    if (status === "SUPERVISOR_APPROVED") {
      await notifyRole(tx, {
        roleName: ROLES.OPERATIONS_MANAGER,
        entityType: "PROCUREMENT_REQUEST",
        entityId: request.id,
        actionUrl: "/admin/operations?section=transferHub",
        title: `Procurement approved by supervisor #${request.id}`,
        message: `${request.warehouse.branch.name} needs Ops review for stock replenishment.`,
      });
    }

    if (status === "WAITING_BOD_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.BOD,
        entityType: "PROCUREMENT_REQUEST",
        entityId: request.id,
        actionUrl: "/admin/bod?section=approvals",
        title: `Procurement needs BOD approval #${request.id}`,
        message: `Ops sent procurement request from ${request.warehouse.branch.name} to BOD.`,
      });
    }

    await tx.auditLog.create({ data: { userId: Number(requestedBy), module: "procurement", action: "procurement.created", description: `Created procurement request #${request.id}`, newValue: { id: request.id, status: request.status, warehouseId: Number(warehouseId) } } });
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

async function updateProcurementRequestStatus(id, { status, actorId, items, sourcingSnapshot, sourcingDecision, sourcingJustification, shortageRequestIds, rejectionReason }) {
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
    if (status === "SUPERVISOR_APPROVED" || (status === "OPS_REVIEWING" && current.status === "PENDING_SUPERVISOR_APPROVAL")) {
      data.supervisorApprovedBy = Number(actorId);
      data.supervisorApprovedAt = new Date();
    }
    if ((status === "OPS_REVIEWING" && current.status !== "PENDING_SUPERVISOR_APPROVAL") || status === "WAITING_BOD_APPROVAL") {
      data.opsReviewedBy = Number(actorId);
      data.opsReviewedAt = new Date();
    }
    if (status === "WAITING_BOD_APPROVAL") {
      data.sourcingSnapshot = sourcingSnapshot;
      data.sourcingDecision = sourcingDecision;
      data.sourcingJustification = sourcingJustification;
      data.shortageRequestIds = shortageRequestIds;
      data.sourcedAt = new Date();
    }
    if (status === "BOD_APPROVED") {
      if (!current.supplierId) throw { status: 400, message: "Supplier is required before BOD approval", code: "VALIDATION_ERROR" };
      data.bodApprovedBy = Number(actorId);
      data.bodApprovedAt = new Date();
      await tx.purchaseOrder.upsert({
        where: { procurementRequestId: current.id },
        update: {},
        create: {
          code: `PO-${current.id}-${Date.now()}`,
          procurementRequestId: current.id,
          supplierId: current.supplierId,
          warehouseId: current.warehouseId,
          orderedBy: Number(actorId),
          note: current.note,
          items: { create: current.items.map((item) => ({ productId: item.productId, orderedQuantity: item.quantity, unitPrice: item.estimatedImportPrice })) },
        },
      });
    }
    if (status === "REJECTED") {
      data.rejectedBy = Number(actorId);
      data.rejectedAt = new Date();
      data.rejectionReason = rejectionReason;
    }

    const updated = await tx.procurementRequest.update({
      where: { id: current.id },
      data,
      select: PROCUREMENT_REQUEST_WORKBENCH_SELECT,
    });

    if (status === "SUPERVISOR_APPROVED" || (status === "OPS_REVIEWING" && current.status === "PENDING_SUPERVISOR_APPROVAL")) {
      await notifyRole(tx, {
        roleName: ROLES.OPERATIONS_MANAGER,
        entityType: "PROCUREMENT_REQUEST",
        entityId: current.id,
        actionUrl: "/admin/operations?section=transferHub",
        title: `Procurement approved by supervisor #${current.id}`,
        message: `${current.warehouse.branch.name} needs Ops review for stock replenishment.`,
      });
    }

    if (status === "WAITING_BOD_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.BOD,
        entityType: "PROCUREMENT_REQUEST",
        entityId: current.id,
        actionUrl: "/admin/bod?section=approvals",
        title: `Procurement needs BOD approval #${current.id}`,
        message: `Ops sent procurement request from ${current.warehouse.branch.name} to BOD.`,
      });
    }

    if (status === "BOD_APPROVED") {
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.warehouse.branchId,
        entityType: "PROCUREMENT_REQUEST",
        entityId: current.id,
        actionUrl: "/staff/warehouse-staff?section=transferCreate",
        title: `Procurement approved #${current.id}`,
        message: "BOD approved supplier import. Warehouse can complete receipt when goods arrive.",
      });
    }

    if (status === "REJECTED") {
      await notifyUsers(tx, [{ id: current.requestedBy }], {
        title: `Procurement request #${current.id} rejected`,
        message: rejectionReason,
        entityType: "PROCUREMENT_REQUEST",
        entityId: current.id,
        actionUrl: "/staff/warehouse-staff?section=transferCreate",
      });
    }

    await tx.auditLog.create({ data: { userId: Number(actorId), module: "procurement", action: `procurement.${String(status).toLowerCase()}`, description: `Procurement #${current.id}: ${current.status} -> ${status}`, oldValue: { status: current.status }, newValue: { status, rejectionReason: rejectionReason || null } } });

    return updated;
  }, WORKBENCH_TRANSACTION_OPTIONS);
}

export {
  actOnInventoryAllocation,
  buildProcurementSourcingSnapshot,
  createProcurementRequest,
  createProcurementInternalTransfer,
  escalateFaultyProductToBod,
  listInventoryAllocations,
  listProcurementRequests,
  resolveTransferDiscrepancy,
  updateProcurementRequestStatus,
  createFaultyProduct,
  createStocktaking,
  createTransferRequest,
  listFaultyProducts,
  listImportReceipts,
  listInventory,
  listInventoryTransactions,
  listStocktakings,
  listSuppliers,
  listTransfers,
  listEligibleTransferReceivers,
  assignTransferReceiver,
  updateFaultyProductStatus,
  updateStocktakingStatus,
  updateTransferRequestStatus,
};
