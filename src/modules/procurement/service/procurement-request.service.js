import * as inventoryRepository from "@/modules/inventory/repository/inventory.repository.js";
import * as repo from "@/modules/procurement/repository/procurement.repository.js";
import { assertInventoryTransition } from "@/modules/inventory-workflows/domain/inventory-workflows.policy.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { getRoleName, getScope } from "@/modules/procurement/service/procurement-scope.service.js";
import {
  assertRole,
  assertStatusTransition,
  toNumber,
} from "@/modules/procurement/domain/procurement.policy.js";

function mapProcurementRequest(item) {
  return {
    ...item,
    items: item.items.map((row) => ({
      ...row,
      estimatedImportPrice: toNumber(row.estimatedImportPrice),
    })),
  };
}

async function listProcurementRequests(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listProcurementRequests({
    branchIds,
    status: query.status,
  });

  return items.map(mapProcurementRequest);
}

async function getProcurementRequestDetail(userId, id) {
  const rows = await listProcurementRequests(userId);
  const request = rows.find((row) => Number(row.id) === Number(id));
  if (!request) throw { status: 404, message: "Procurement request not found", code: "RESOURCE_NOT_FOUND" };
  return request;
}

async function createProcurementRequest(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  assertRole(roleName, [ROLES.WAREHOUSE_STAFF, ROLES.STORE_SUPERVISOR], "Chỉ Warehouse hoặc Supervisor được tạo yêu cầu nhập hàng");

  const allowedWarehouses =
    await inventoryRepository.listWarehousesByScope({ branchIds });
  const allowedWarehouseIds = new Set(allowedWarehouses.map((warehouse) => warehouse.id));
  if (!allowedWarehouseIds.has(Number(payload.warehouseId))) {
    throw { status: 403, message: "Warehouse is outside your branch scope", code: "PERMISSION_DENIED" };
  }

  const initialStatus = roleName === ROLES.WAREHOUSE_STAFF
    ? "PENDING_SUPERVISOR_APPROVAL"
    : "SUPERVISOR_APPROVED";

  const created = await repo.createProcurementRequest({
    warehouseId: payload.warehouseId,
    supplierId: payload.supplierId,
    requestedBy: userId,
    actorId: userId,
    status: initialStatus,
    note: payload.note,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "procurement.create",
    description: `Created procurement request #${created.id}`,
    newValue: { id: created.id, status: created.status },
  });

  return mapProcurementRequest(created);
}

async function updateProcurementRequestStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const roleName = getRoleName(scope);
  const requests = await repo.listProcurementRequests({ branchIds, status: undefined });
  const existed = requests.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Procurement request not found", code: "RESOURCE_NOT_FOUND" };
  assertInventoryTransition("procurement", existed.status, payload.status);
  let sourcingSnapshot;
  if (payload.status === "WAITING_BOD_APPROVAL") {
    if (!payload.sourcingDecision) throw { status: 400, code: "SOURCING_DECISION_REQUIRED", message: "OPS phải ghi nhận kết quả kiểm tra nguồn trước khi trình BOD" };
    sourcingSnapshot = await repo.buildProcurementSourcingSnapshot((existed.items || []).map((item) => item.product?.id || item.productId), existed.warehouse.id);
    // The snapshot remains evidence for BOD. OPS may still escalate after a
    // previously selected source rejected the transfer.
  }

  if (payload.status === "CONFIRMED" && existed.paymentMethod !== "COD") {
    const hasSuccessfulPayment = (existed.payments || []).some((payment) => payment.status === "SUCCEEDED");
    if (!hasSuccessfulPayment) {
      throw { status: 409, code: "PAYMENT_REQUIRED", message: "Electronic payment must succeed before confirming the order" };
    }
  }
  if (payload.status === "BOD_APPROVED" && !existed.sourcingSnapshot) throw { status: 409, code: "SOURCING_SNAPSHOT_REQUIRED", message: "BOD cannot approve procurement without an Operations sourcing snapshot" };

  if (payload.status === "SUPERVISOR_APPROVED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR], "Only supervisor can approve branch procurement requests");
    assertStatusTransition(existed.status, payload.status, { PENDING_SUPERVISOR_APPROVAL: ["SUPERVISOR_APPROVED", "REJECTED", "CANCELLED"] });
  } else if (payload.status === "OPS_REVIEWING" || payload.status === "WAITING_BOD_APPROVAL") {
    const supervisorHandoff = payload.status === "OPS_REVIEWING" && existed.status === "PENDING_SUPERVISOR_APPROVAL";
    assertRole(roleName, supervisorHandoff ? [ROLES.STORE_SUPERVISOR] : [ROLES.OPERATIONS_MANAGER], supervisorHandoff ? "Only branch supervisor can approve this procurement" : "Only ops can review procurement requests");
    assertStatusTransition(existed.status, payload.status, {
      PENDING_SUPERVISOR_APPROVAL: ["OPS_REVIEWING"],
      SUPERVISOR_APPROVED: ["OPS_REVIEWING", "WAITING_BOD_APPROVAL", "REJECTED", "CANCELLED"],
      OPS_REVIEWING: ["WAITING_BOD_APPROVAL", "REJECTED", "CANCELLED"],
    });
  } else if (payload.status === "BOD_APPROVED") {
    assertRole(roleName, [ROLES.BOD], "Only BOD can approve supplier procurement");
    assertStatusTransition(existed.status, payload.status, { WAITING_BOD_APPROVAL: ["BOD_APPROVED", "REJECTED", "CANCELLED"] });
  } else if (payload.status === "REJECTED" || payload.status === "CANCELLED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER, ROLES.BOD], "Only approvers can reject/cancel procurement");
  }

  const updated = await repo.updateProcurementRequestStatus(id, {
    status: payload.status,
    actorId: userId,
    items: payload.items,
    sourcingSnapshot,
    sourcingDecision: payload.sourcingDecision,
    sourcingJustification: payload.sourcingJustification,
    shortageRequestIds: payload.shortageRequestIds,
    rejectionReason: payload.rejectionReason,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "procurement.status.update",
    description: `Updated procurement #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return mapProcurementRequest(updated);
}

export {
  createProcurementRequest,
  getProcurementRequestDetail,
  listProcurementRequests,
  updateProcurementRequestStatus,
};
