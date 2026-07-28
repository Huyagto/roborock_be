import * as repo from "@/modules/inventory/repository/inventory.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { getRoleName, getScope } from "@/modules/inventory/service/inventory-scope.service.js";
import { assertRole } from "@/modules/inventory/domain/inventory.policy.js";

async function listStocktakingDiscrepancies(userId) {
  const { branchIds } = await getScope(userId);
  return repo.listStocktakingDiscrepancies({ branchIds });
}

async function reportStocktakingDiscrepancy(userId, stocktakingId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  assertRole(getRoleName(scope), [ROLES.WAREHOUSE_STAFF], "Only warehouse staff can report stocktaking discrepancy workflow");
  const stocktakings = await repo.listStocktakings({ branchIds, status: undefined });
  const existed = stocktakings.find((item) => Number(item.id) === Number(stocktakingId));
  if (!existed) throw { status: 404, message: "Stocktaking not found", code: "RESOURCE_NOT_FOUND" };
  if (!existed.items.some((item) => Number(item.actualQuantity) !== Number(item.systemQuantity))) {
    throw { status: 400, message: "Stocktaking has no discrepancy to report", code: "VALIDATION_ERROR" };
  }

  const reported = await repo.reportStocktakingDiscrepancy({
    stocktakingId,
    actorId: userId,
    severity: payload.severity,
    note: payload.note,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "stocktaking.discrepancy.report",
    description: `Reported discrepancy workflow for stocktaking #${stocktakingId}`,
    newValue: reported,
  });

  return reported;
}

async function reviewStocktakingDiscrepancy(userId, stocktakingId, payload) {
  const scope = await getScope(userId);
  assertRole(getRoleName(scope), [ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER, ROLES.BOD], "Only approvers can review stocktaking discrepancies");
  const reviewed = await repo.reviewStocktakingDiscrepancy({
    stocktakingId,
    actorId: userId,
    decision: payload.decision,
    note: payload.note,
  });
  if (!reviewed) throw { status: 404, message: "Stocktaking not found", code: "RESOURCE_NOT_FOUND" };

  await recordAudit({
    userId,
    module: "workbench",
    action: "stocktaking.discrepancy.review",
    description: `Reviewed discrepancy workflow for stocktaking #${stocktakingId}`,
    newValue: reviewed,
  });

  return reviewed;
}

export {
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
};
