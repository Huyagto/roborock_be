import * as repo from "@/modules/inventory/repository/inventory.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { getRoleName, getScope } from "@/modules/inventory/service/inventory-scope.service.js";
import { assertRole } from "@/modules/inventory/domain/inventory.policy.js";

async function escalateFaultyProductToBod(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.OPERATIONS_MANAGER], "Only operations manager can escalate faulty stock to BOD");

  const items = await repo.listFaultyProducts({ branchIds, status: undefined });
  const existed = items.find((item) => Number(item.id) === Number(payload.faultyProductId));
  if (!existed) {
    throw { status: 404, message: "Faulty product not found", code: "RESOURCE_NOT_FOUND" };
  }

  const escalated = await repo.escalateFaultyProductToBod({
    faultyProductId: payload.faultyProductId,
    actorId: userId,
    note: payload.note,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "faulty-product.escalate",
    description: `Escalated faulty product #${payload.faultyProductId} to BOD`,
    oldValue: { status: existed.status },
    newValue: { escalated: true, note: payload.note || "" },
  });

  return escalated;
}

export { escalateFaultyProductToBod };
