import * as repo from "@/modules/customer-care/repository/customer-care.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { createShippingOrder } from "@/shared/services/shipping.service.js";
import {
  getRoleName,
  getScope,
} from "@/modules/customer-care/service/customer-care-scope.service.js";
import {
  assertRole,
  assertStatusTransition,
  getOnlineOrderBranchIds,
  toNumber,
} from "@/modules/customer-care/domain/customer-care.policy.js";

async function listOnlineOrders(userId, query = {}) {
  const scope = await getScope(userId);
  const branchIds = getOnlineOrderBranchIds(scope);
  const items = await repo.listOnlineOrders({ branchIds, status: query.status });

  return items.map((item) => ({
    ...item,
    totalAmount: toNumber(item.totalAmount),
    shippingFee: toNumber(item.shippingFee),
    depositAmount: toNumber(item.depositAmount),
    codAmountDue: toNumber(item.codAmountDue),
    outboundShippingCost: toNumber(item.outboundShippingCost),
    returnShippingCost: toNumber(item.returnShippingCost),
    depositForfeitedAmount: toNumber(item.depositForfeitedAmount),
    depositRefundedAmount: toNumber(item.depositRefundedAmount),
    items: item.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    payments: item.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  }));
}

async function updateOnlineOrderDetails(userId, id, payload) {
  const scope = await getScope(userId);
  const branchIds = getOnlineOrderBranchIds(scope);
  assertRole(getRoleName(scope), [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR], "Only service staff or supervisor can update online order details");
  const orders = await repo.listOnlineOrders({ branchIds, status: undefined });
  const existed = orders.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Order not found", code: "RESOURCE_NOT_FOUND" };

  if (payload.branchId && branchIds !== null && !branchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Destination branch is outside your scope", code: "PERMISSION_DENIED" };
  }

  const updated = await repo.updateOnlineOrderDetails(id, payload);
  await recordAudit({
    userId,
    module: "workbench",
    action: "online-order.detail.update",
    description: `Updated online order #${id} details`,
    oldValue: {
      branchId: existed.branch?.id || null,
      shippingAddress: existed.shippingAddress,
      trackingNumber: existed.trackingNumber || null,
      note: existed.note || null,
    },
    newValue: {
      branchId: updated?.branch?.id || null,
      shippingAddress: updated?.shippingAddress || null,
      trackingNumber: updated?.trackingNumber || null,
      note: updated?.note || null,
    },
  });

  return {
    ...updated,
    totalAmount: toNumber(updated.totalAmount),
    shippingFee: toNumber(updated.shippingFee),
    depositAmount: toNumber(updated.depositAmount),
    codAmountDue: toNumber(updated.codAmountDue),
    items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    payments: updated.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  };
}

async function updateOnlineOrderStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const branchIds = getOnlineOrderBranchIds(scope);
  const roleName = getRoleName(scope);
  const orders = await repo.listOnlineOrders({ branchIds, status: undefined });
  const existed = orders.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Order not found", code: "RESOURCE_NOT_FOUND" };

  if (["CONFIRMED", "PREPARING", "SHIPPING", "DELIVERED", "DELIVERY_FAILED", "RETURNING_TO_WAREHOUSE"].includes(payload.status)) {
    assertRole(roleName, [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR], "Only service staff or supervisor can update online order service status");
  }

  if (["RETURNED_TO_WAREHOUSE", "DEPOSIT_REVIEW"].includes(payload.status)) {
    assertRole(roleName, [ROLES.WAREHOUSE_STAFF, ROLES.STORE_SUPERVISOR], "Only warehouse or supervisor can confirm returned COD goods");
  }

  if (existed.status === "DEPOSIT_REVIEW" && payload.status === "CANCELLED") {
    assertRole(roleName, [ROLES.STORE_SUPERVISOR], "Only supervisor can decide a COD deposit");
    const decided = Number(payload.depositForfeitedAmount || 0) + Number(payload.depositRefundedAmount || 0);
    if (Math.round(decided) !== Math.round(Number(existed.depositAmount || 0))) {
      throw { status: 400, code: "COD_DEPOSIT_DECISION_MISMATCH", message: "Refunded and forfeited amounts must equal the paid deposit" };
    }
  }

  if (payload.status === "READY_TO_SHIP") {
    throw { status: 400, message: "READY_TO_SHIP must be confirmed by warehouse pick flow", code: "INVALID_WORKFLOW_TRANSITION" };
  }

  assertStatusTransition(existed.status, payload.status, {
    PENDING_CONFIRMATION: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["PREPARING", "CANCELLED"],
    PREPARING: ["CANCELLED"],
    READY_TO_SHIP: ["SHIPPING", "CANCELLED"],
    SHIPPING: ["DELIVERED", "DELIVERY_FAILED"],
    DELIVERY_FAILED: ["RETURNING_TO_WAREHOUSE"],
    RETURNING_TO_WAREHOUSE: ["RETURNED_TO_WAREHOUSE"],
    RETURNED_TO_WAREHOUSE: ["DEPOSIT_REVIEW"],
    DEPOSIT_REVIEW: ["CANCELLED"],
  });

  const shipping = payload.status === "SHIPPING"
    ? await createShippingOrder({ order: existed })
    : undefined;
  const updated = await repo.updateOnlineOrderStatus(id, { status: payload.status, actorId: userId, shipping, payload });
  await recordAudit({
    userId,
    module: "workbench",
    action: "online-order.status.update",
    description: `Updated online order #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status },
  });

  return {
    ...updated,
    totalAmount: toNumber(updated.totalAmount),
    shippingFee: toNumber(updated.shippingFee),
    depositAmount: toNumber(updated.depositAmount),
    codAmountDue: toNumber(updated.codAmountDue),
    items: updated.items.map((row) => ({ ...row, price: toNumber(row.price) })),
    payments: updated.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  };
}

export {
  listOnlineOrders,
  updateOnlineOrderDetails,
  updateOnlineOrderStatus,
};
