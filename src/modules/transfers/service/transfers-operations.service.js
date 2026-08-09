import * as repo from "@/modules/transfers/repository/transfers.repository.js";
import { assertInventoryTransition } from "@/modules/inventory-workflows/domain/inventory-workflows.policy.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  getRoleName,
  getScope,
} from "@/modules/transfers/service/transfers-scope.service.js";
import {
  assertRole,
  assertStatusTransition,
} from "@/modules/transfers/domain/transfers.policy.js";

async function listTransfers(userId, query = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const rows = await repo.listTransfers({
    branchIds,
    status: query.status,
  });
  if (getRoleName(scope) !== ROLES.WAREHOUSE_STAFF || branchIds === null) return rows;
  return rows.filter((row) => {
    const status = String(row.status || "");
    if (["WAITING_SOURCE_WAREHOUSE", "APPROVED", "SOURCE_WAREHOUSE_PICKING", "PARTIALLY_DISPATCHED", "DISPATCHED"].includes(status)) {
      return branchIds.includes(Number(row.fromWarehouse?.branch?.id));
    }
    if (status === "IN_TRANSIT") return false;
    if (["DESTINATION_RECEIVING", "PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED"].includes(status)) {
      return Number(row.receiver?.id) === Number(userId)
        && branchIds.includes(Number(row.toWarehouse?.branch?.id));
    }
    return branchIds.includes(Number(row.fromWarehouse?.branch?.id)) || branchIds.includes(Number(row.toWarehouse?.branch?.id));
  });
}

async function listTransferReceiverOptions(userId, id) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.STORE_SUPERVISOR], "Only the receiving branch supervisor can assign a receiver");
  const transfer = (await repo.listTransfers({ branchIds: scope.branchIds })).find((row) => Number(row.id) === Number(id));
  if (!transfer) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Transfer not found" };
  const receivingBranchId = Number(transfer.toWarehouse?.branch?.id);
  if (scope.branchIds !== null && !scope.branchIds.includes(receivingBranchId)) {
    throw { status: 403, code: "PERMISSION_DENIED", message: "Supervisor can only assign receipts for their own branch" };
  }
  if (!["IN_TRANSIT", "DESTINATION_RECEIVING"].includes(transfer.status)) {
    throw { status: 409, code: "INVALID_WORKFLOW_STATE", message: "Transfer is not waiting for receiver assignment" };
  }
  return repo.listEligibleTransferReceivers(receivingBranchId);
}

async function assignTransferReceiver(userId, id, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.STORE_SUPERVISOR], "Only the receiving branch supervisor can assign a receiver");
  const transfer = (await repo.listTransfers({ branchIds: scope.branchIds })).find((row) => Number(row.id) === Number(id));
  if (!transfer) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Transfer not found" };
  const receivingBranchId = Number(transfer.toWarehouse?.branch?.id);
  if (scope.branchIds !== null && !scope.branchIds.includes(receivingBranchId)) {
    throw { status: 403, code: "PERMISSION_DENIED", message: "Supervisor can only assign receipts for their own branch" };
  }
  return repo.assignTransferReceiver({
    transferId: id,
    warehouseStaffId: payload.warehouseStaffId,
    supervisorId: userId,
  });
}

async function getTransferDetail(userId, id) {
  const rows = await listTransfers(userId);
  const transfer = rows.find((row) => Number(row.id) === Number(id));
  if (!transfer) throw { status: 404, message: "Transfer not found", code: "RESOURCE_NOT_FOUND" };
  return transfer;
}

async function createTransferRequest(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF, ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only warehouse, supervisor or ops can create transfer requests");
  const allowedWarehouses = await repo.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));
  const allWarehouses = await repo.listWarehousesByScope({ branchIds: null });
  const allWarehouseIds = new Set(allWarehouses.map((warehouse) => warehouse.id));

  if (!allowedWarehouseIds.has(Number(payload.fromWarehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  if (!allWarehouseIds.has(Number(payload.toWarehouseId))) {
    throw { status: 404, message: "Destination warehouse not found", code: "RESOURCE_NOT_FOUND" };
  }

  if (Number(payload.fromWarehouseId) === Number(payload.toWarehouseId)) {
    throw { status: 400, message: "Source and destination warehouse must be different", code: "VALIDATION_ERROR" };
  }

  const created = await repo.createTransferRequest({
    requestedBy: userId,
    fromWarehouseId: payload.fromWarehouseId,
    toWarehouseId: payload.toWarehouseId,
    note: payload.note,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "transfer.create",
    description: `Created transfer request #${created.id}`,
    newValue: { id: created.id, status: created.status },
  });

  return created;
}

async function updateTransferStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const transfers = await repo.listTransfers({ branchIds, status: undefined });
  const existed = transfers.find((item) => Number(item.id) === Number(id));

  if (!existed) {
    throw { status: 404, message: "Transfer not found", code: "RESOURCE_NOT_FOUND" };
  }
  assertInventoryTransition("transfer", existed.status, payload.status);
  const receivingStatus = [
    "PARTIALLY_RECEIVED",
    "DISCREPANCY_REPORTED",
    "COMPLETED",
  ].includes(payload.status);
  const requiresEvidence = receivingStatus ||
    ["PARTIALLY_DISPATCHED", "DISPATCHED"].includes(payload.status) ||
    (payload.status === "IN_TRANSIT" &&
      existed.status === "WAITING_SOURCE_WAREHOUSE");
  if (requiresEvidence && !payload.evidenceUrl) {
    throw {
      status: 400,
      code: "INVENTORY_EVIDENCE_REQUIRED",
      message: receivingStatus
        ? "Vui lòng tải ảnh minh chứng nhận hàng trước khi xác nhận"
        : "Vui lòng tải ảnh minh chứng xuất kho trước khi xác nhận",
    };
  }

  if (["APPROVED", "WAITING_SOURCE_WAREHOUSE"].includes(payload.status)) {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR], "Only store supervisor can approve branch transfer requests");
    assertStatusTransition(existed.status, payload.status, {
      PENDING: ["APPROVED", "REJECTED", "CANCELLED"],
      WAITING_SOURCE_SUPERVISOR: ["WAITING_SOURCE_WAREHOUSE", "REJECTED", "CANCELLED"],
    });
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) {
      throw { status: 403, message: "Supervisor can only approve requests from their managed branch", code: "PERMISSION_DENIED" };
    }
  } else if (payload.status === "SOURCE_WAREHOUSE_PICKING") {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only source warehouse can start picking");
    assertStatusTransition(existed.status, payload.status, { APPROVED: ["SOURCE_WAREHOUSE_PICKING"] });
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) throw { status: 403, message: "Only source branch warehouse can pick", code: "PERMISSION_DENIED" };
  } else if (["PARTIALLY_DISPATCHED", "DISPATCHED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only source warehouse can dispatch transfer");
    assertStatusTransition(existed.status, payload.status, { SOURCE_WAREHOUSE_PICKING: ["PARTIALLY_DISPATCHED", "DISPATCHED"], PARTIALLY_DISPATCHED: ["PARTIALLY_DISPATCHED", "DISPATCHED"], DISPATCHED: ["DISPATCHED"] });
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) throw { status: 403, message: "Only source branch warehouse can dispatch", code: "PERMISSION_DENIED" };
  } else if (payload.status === "IN_TRANSIT" && existed.status === "WAITING_SOURCE_WAREHOUSE") {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only source warehouse can confirm transfer outbound");
    if (branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) throw { status: 403, message: "Only source branch warehouse can confirm outbound", code: "PERMISSION_DENIED" };
  } else if (payload.status === "IN_TRANSIT") {
    assertRole(roleName, [ROLES.OPERATIONS_MANAGER], "Only operations can mark a dispatched transfer in transit");
    assertStatusTransition(existed.status, payload.status, { DISPATCHED: ["IN_TRANSIT"] });
  } else if (["PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "COMPLETED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF], "Only destination warehouse can receive transfer");
    assertStatusTransition(existed.status, payload.status, { DESTINATION_RECEIVING: ["PARTIALLY_RECEIVED", "DISCREPANCY_REPORTED", "COMPLETED"], PARTIALLY_RECEIVED: ["PARTIALLY_RECEIVED", "COMPLETED", "DISCREPANCY_REPORTED"], COMPLETED: ["COMPLETED"] });
    if (branchIds !== null && !branchIds.includes(Number(existed.toWarehouse.branch.id))) throw { status: 403, message: "Only destination branch warehouse can receive", code: "PERMISSION_DENIED" };
    if (Number(existed.receiver?.id) !== Number(userId)) throw { status: 403, message: "Only the assigned warehouse staff can receive this transfer", code: "TRANSFER_RECEIVER_MISMATCH" };
  } else if (payload.status === "REJECTED" || payload.status === "CANCELLED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER], "Only supervisor or ops can reject/cancel transfer requests");
    assertStatusTransition(existed.status, payload.status, { PENDING: ["REJECTED", "CANCELLED"], WAITING_SOURCE_SUPERVISOR: ["REJECTED", "CANCELLED"], APPROVED: ["CANCELLED"], WAITING_SOURCE_WAREHOUSE: ["CANCELLED"], SOURCE_WAREHOUSE_PICKING: ["CANCELLED"] });
    if (roleName === ROLES.STORE_SUPERVISOR && branchIds !== null && !branchIds.includes(Number(existed.fromWarehouse.branch.id))) throw { status: 403, message: "Supervisor can only cancel source-branch transfers", code: "PERMISSION_DENIED" };
  }

  const updated = await repo.updateTransferRequestStatus(id, {
    status: payload.status,
    actorId: userId,
    items: payload.items,
    note: payload.status === "DISCREPANCY_REPORTED" && payload.issueType
      ? `[${payload.issueType}] ${payload.note}`
      : payload.note,
    idempotencyKey: payload.idempotencyKey,
    evidenceUrl: payload.evidenceUrl,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "transfer.status.update",
    description: `Updated transfer #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: {
      status: payload.status,
      evidenceUrl: payload.evidenceUrl || null,
    },
  });

  return updated;
}

async function resolveTransferDiscrepancy(userId, transferId, discrepancyId, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.OPERATIONS_MANAGER], "Only operations can resolve transfer discrepancies");
  const transfer = (await repo.listTransfers({ branchIds: scope.branchIds, status: undefined })).find((item) => Number(item.id) === Number(transferId));
  if (!transfer) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Transfer not found" };
  const result = await repo.resolveTransferDiscrepancy({ transferId, discrepancyId, resolvedBy: userId, ...payload });
  await recordAudit({ userId, module: "workbench", action: "transfer.discrepancy.resolve", description: `Resolved discrepancy #${discrepancyId} of transfer #${transferId}`, newValue: payload });
  return result;
}

export {
  assignTransferReceiver,
  createTransferRequest,
  getTransferDetail,
  listTransferReceiverOptions,
  listTransfers,
  resolveTransferDiscrepancy,
  updateTransferStatus,
};
