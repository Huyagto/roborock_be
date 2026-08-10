import * as repository from "@/modules/inventory/repository/inventory.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  getRoleName,
  getScope,
} from "@/modules/inventory/service/inventory-scope.service.js";
import {
  assertRole,
  toNumber,
} from "@/modules/inventory/domain/inventory.policy.js";

async function listWarehousePickRequests(userId) {
  const { branchIds } = await getScope(userId);
  const items = await repository.listWarehousePickRequests({
    branchIds,
  });
  return items.map((item) => ({
    ...item,
    totalAmount: toNumber(item.totalAmount),
    ...(item.shippingFee == null
      ? {}
      : { shippingFee: toNumber(item.shippingFee) }),
    items: item.items.map((row) => ({
      ...row,
      price: toNumber(row.price),
    })),
    ...(Array.isArray(item.payments)
      ? {
          payments: item.payments.map((payment) => ({
            ...payment,
            amount: toNumber(payment.amount),
          })),
        }
      : {}),
  }));
}

async function completeWarehousePickRequest(userId, type, id, payload = {}) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(
    getRoleName(scope),
    [ROLES.WAREHOUSE_STAFF],
    "Only warehouse staff can complete pick requests",
  );
  const evidenceUrl = String(payload.evidenceUrl || "").trim();
  if (!evidenceUrl) {
    throw {
      status: 400,
      code: "INVENTORY_EVIDENCE_REQUIRED",
      message: "Vui lòng tải ảnh minh chứng xuất kho trước khi xác nhận",
    };
  }

  if (type === "pos") {
    const updated = await repository.completePosPickRequest(id, {
      actorId: userId,
      branchIds,
      evidenceUrl,
      items: payload.items,
    });
    if (!updated) {
      throw {
        status: 404,
        message: "Warehouse pick request not found",
        code: "RESOURCE_NOT_FOUND",
      };
    }
    return {
      type: "pos",
      ...updated,
      totalAmount: toNumber(updated.totalAmount),
      items: updated.items.map((row) => ({
        ...row,
        price: toNumber(row.price),
      })),
    };
  }

  if (type === "online") {
    const requests = await repository.listWarehousePickRequests({
      branchIds,
    });
    const existed = requests.find(
      (item) =>
        item.type === type && Number(item.id) === Number(id),
    );
    if (!existed) {
      throw {
        status: 404,
        message: "Warehouse pick request not found",
        code: "RESOURCE_NOT_FOUND",
      };
    }
    const updated = await repository.completeOnlinePickRequest(id, {
      actorId: userId,
      evidenceUrl,
      items: payload.items,
    });
    return {
      type: "online",
      ...updated,
      totalAmount: toNumber(updated.totalAmount),
      shippingFee: toNumber(updated.shippingFee),
      items: updated.items.map((row) => ({
        ...row,
        price: toNumber(row.price),
      })),
      payments: updated.payments.map((payment) => ({
        ...payment,
        amount: toNumber(payment.amount),
      })),
    };
  }

  throw {
    status: 400,
    message: "Invalid pick request type",
    code: "VALIDATION_ERROR",
  };
}

async function rejectWarehousePickRequest(
  userId,
  type,
  id,
  payload,
) {
  const scope = await getScope(userId);
  assertRole(
    getRoleName(scope),
    [ROLES.WAREHOUSE_STAFF],
    "Only warehouse staff can reject pick requests",
  );
  const updated = await repository.rejectWarehousePickRequest(
    type,
    id,
    {
      actorId: userId,
      branchIds: scope.branchIds,
      reason: payload.reason,
    },
  );
  if (!updated) {
    throw {
      status: 404,
      message: "Warehouse pick request not found",
      code: "RESOURCE_NOT_FOUND",
    };
  }
  await recordAudit({
    userId,
    module: "workbench",
    action: "warehouse-pick.reject",
    description: `Rejected ${type} warehouse pick request #${id}`,
    newValue: {
      type,
      orderId: Number(id),
      reason: payload.reason,
    },
  });
  return updated;
}

export {
  completeWarehousePickRequest,
  listWarehousePickRequests,
  rejectWarehousePickRequest,
};
