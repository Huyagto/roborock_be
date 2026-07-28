import * as repo from "@/modules/pos/repository/pos.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  getRoleName,
  getScope,
} from "@/modules/pos/service/pos-scope.service.js";
import {
  assertRole,
  assertStatusTransition,
  normalizePosOrderPayload,
  toNumber,
} from "@/modules/pos/domain/pos.policy.js";

async function listPosOrders(userId, query = {}) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listPosOrders({
    branchIds,
    status: query.status,
  });

  return items.map(normalizePosOrderPayload);
}

async function createPosSale(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.POS_STAFF], "Only POS staff can create POS sales");
  if (branchIds !== null && !branchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Branch is outside your scope", code: "PERMISSION_DENIED" };
  }
  const scopedBranchId = branchIds?.length === 1 ? branchIds[0] : Number(payload.branchId);

  const created = await repo.createPosSale({
    branchId: scopedBranchId,
    staffId: userId,
    customerId: payload.customerId,
    paymentMethod: payload.paymentMethod,
    note: payload.note,
    markAsPaid: payload.markAsPaid !== false,
    discountCode: payload.discountCode,
    discountType: payload.discountType,
    discountValue: payload.discountValue,
    items: payload.items,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "pos.sale.create",
    description: `Created POS order #${created.id}`,
    newValue: { id: created.id, status: created.status, totalAmount: toNumber(created.totalAmount) },
  });

  return normalizePosOrderPayload(created);
}

async function updatePosOrderStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.POS_STAFF, ROLES.STORE_SUPERVISOR], "Only POS staff or supervisor can update POS order status");
  const existed = await repo.getPosOrder({ branchIds, id });

  if (!existed) throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };

  if (payload.status === existed.status) {
    return normalizePosOrderPayload(existed);
  }

  if (payload.status === "COMPLETED") {
    throw { status: 400, message: "POS completion must be confirmed by warehouse pick flow", code: "INVALID_WORKFLOW_TRANSITION" };
  }

  assertStatusTransition(existed.status, payload.status, {
    DRAFT: ["PENDING_PAYMENT", "CANCELLED"],
    PENDING_PAYMENT: ["PAID", "CANCELLED"],
    PAID: ["CANCELLED"],
  });

  if (payload.status === "CANCELLED") {
    return cancelPosOrder(userId, id, {});
  }

  const updated = await repo.updatePosOrderStatus(id, { status: payload.status });
  await recordAudit({
    userId,
    module: "workbench",
    action: "pos-order.status.update",
    description: `Updated POS order #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return normalizePosOrderPayload(updated);
}

async function cancelPosOrder(userId, id, payload = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.POS_STAFF, ROLES.STORE_SUPERVISOR], "Only POS staff or supervisor can cancel POS orders");
  const existed = await repo.getPosOrder({ branchIds, id });

  if (!existed) throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };
  if (existed.status === "CANCELLED") return normalizePosOrderPayload(existed);
  if (!["DRAFT", "PENDING_PAYMENT", "PAID"].includes(existed.status)) {
    throw { status: 400, message: "Completed POS orders cannot be cancelled", code: "INVALID_WORKFLOW_TRANSITION" };
  }

  const updated = await repo.cancelPosOrder(id, {
    reason: payload.reason,
    actorId: userId,
    branchIds,
  });

  return normalizePosOrderPayload(updated);
}

export {
  cancelPosOrder,
  createPosSale,
  listPosOrders,
  updatePosOrderStatus,
};

