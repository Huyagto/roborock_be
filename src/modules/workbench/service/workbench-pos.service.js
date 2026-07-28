import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { getRoleName, getScope } from "@/modules/workbench/service/workbench-scope.service.js";
import {
  assertRole,
  assertStatusTransition,
  normalizePosOrderPayload,
  toNumber,
} from "./workbench-service-helpers.js";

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

async function listWarehousePickRequests(userId) {
  const { branchIds } = await getScope(userId);
  const items = await repo.listWarehousePickRequests({ branchIds });
  return items.map((item) => ({
    ...item,
    totalAmount: toNumber(item.totalAmount),
    items: item.items.map((row) => ({ ...row, price: toNumber(row.price) })),
  }));
}

async function completeWarehousePickRequest(userId, type, id) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF], "Only warehouse staff can complete pick requests");
  if (type === "pos") {
    const updated = await repo.completePosPickRequest(id, { actorId: userId, branchIds });
    if (!updated) throw { status: 404, message: "Warehouse pick request not found", code: "RESOURCE_NOT_FOUND" };
    return {
      type: "pos",
      ...updated,
      totalAmount: toNumber(updated.totalAmount),
      items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    };
  }

  if (type === "online") {
    const requests = await repo.listWarehousePickRequests({ branchIds });
    const existed = requests.find((item) => item.type === type && Number(item.id) === Number(id));
    if (!existed) throw { status: 404, message: "Warehouse pick request not found", code: "RESOURCE_NOT_FOUND" };
    const updated = await repo.completeOnlinePickRequest(id, { actorId: userId });
    return {
      type: "online",
      ...updated,
      totalAmount: toNumber(updated.totalAmount),
      shippingFee: toNumber(updated.shippingFee),
      items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
      payments: updated.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
    };
  }

  throw { status: 400, message: "Invalid pick request type", code: "VALIDATION_ERROR" };
}

async function rejectWarehousePickRequest(userId, type, id, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF], "Only warehouse staff can reject pick requests");
  const updated = await repo.rejectWarehousePickRequest(type, id, {
    actorId: userId,
    branchIds: scope.branchIds,
    reason: payload.reason,
  });
  if (!updated) throw { status: 404, message: "Warehouse pick request not found", code: "RESOURCE_NOT_FOUND" };
  await recordAudit({
    userId,
    module: "workbench",
    action: "warehouse-pick.reject",
    description: `Rejected ${type} warehouse pick request #${id}`,
    newValue: { type, orderId: Number(id), reason: payload.reason },
  });
  return updated;
}

export {
  cancelPosOrder,
  completeWarehousePickRequest,
  createPosSale,
  listPosOrders,
  listWarehousePickRequests,
  rejectWarehousePickRequest,
  updatePosOrderStatus,
};

