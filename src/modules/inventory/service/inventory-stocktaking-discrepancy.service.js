import * as repo from "@/modules/inventory/repository/inventory.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { getScope } from "@/modules/inventory/service/inventory-scope.service.js";

async function listStocktakingDiscrepancies(userId) {
  const { branchIds } = await getScope(userId);
  return repo.listStocktakingDiscrepancies({ branchIds });
}

async function reportStocktakingDiscrepancy(userId, stocktakingId, payload) {
  const { branchIds } = await getScope(userId);
  const existed = await repo.getStocktakingById({ id: stocktakingId, branchIds });
  if (!existed) {
    throw { status: 404, message: "Không tìm thấy phiếu kiểm kê", code: "RESOURCE_NOT_FOUND" };
  }
  if (!existed.summary.discrepancyItems) {
    throw { status: 400, message: "Phiếu kiểm kê không có chênh lệch", code: "VALIDATION_ERROR" };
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

export {
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
};
