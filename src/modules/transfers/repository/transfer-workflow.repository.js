import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { proposeCustomerOrderAllocations } from "@/modules/inventory-workflows/service/allocation.service.js";
import {
  USER_NAME_EMAIL_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
} from "@/modules/inventory/repository/inventory.selectors.js";
import {
  TRANSFER_ITEM_SELECT,
} from "@/modules/transfers/repository/transfers.selectors.js";
import {
  notifyRole,
  notifyUsers,
} from "@/shared/notifications/operational-notification.repository.js";
import { OPERATIONAL_TRANSACTION_OPTIONS } from "@/shared/persistence/operational-transaction-options.js";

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

async function updateTransferRequestStatus(
  id,
  { status, actorId, items = [], note, idempotencyKey, evidenceUrl },
) {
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
      const movement = await tx.transferMovement.create({ data: { transferRequestId: request.id, type: "DISPATCH", idempotencyKey: idempotencyKey || `TD-${request.id}-${Date.now()}`, actorId: Number(actorId), note, evidenceUrl } });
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
      const movement = await tx.transferMovement.create({ data: { transferRequestId: request.id, type: "DISPATCH", idempotencyKey: idempotencyKey || `TD-${request.id}-${Date.now()}`, actorId: Number(actorId), note, evidenceUrl } });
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
    if (["PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "COMPLETED"].includes(status)) {
      const movement = await tx.transferMovement.create({ data: { transferRequestId: request.id, type: "RECEIPT", idempotencyKey: idempotencyKey || `TR-${request.id}-${Date.now()}`, actorId: Number(actorId), note, evidenceUrl } });
      for (const item of request.items) {
        const input = items.find((row) => Number(row.productId) === item.productId);
        const remaining = Math.max(0, Number(item.dispatchedQuantity) - Number(item.receivedQuantity) - Number(item.missingQuantity));
        const received = Number(input?.quantity ?? remaining);
        const damaged = Number(input?.damagedQuantity || 0);
        const missing = Number(input?.missingQuantity || 0);
        if (received < 0 || damaged > received || received + missing > remaining) throw { status: 409, code: "TRANSFER_RECEIPT_EXCEEDS_IN_TRANSIT", message: "Receipt and missing quantities exceed in-transit remaining quantity" };
        if (status === "COMPLETED" && received + missing !== remaining) throw { status: 409, code: "TRANSFER_REMAINING_NOT_RECEIVED", message: "Use partial receipt or discrepancy before completing transfer" };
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
  }, OPERATIONAL_TRANSACTION_OPTIONS);
  return result;
}

export {
  createTransferRequest,
  updateTransferRequestStatus,
};
