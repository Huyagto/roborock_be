import * as repository from "@/modules/procurement/repository/procurement.repository.js";
import { getScope } from "@/modules/procurement/service/procurement-scope.service.js";

async function listProcurementApprovalHistory(
  userId,
  query = {},
) {
  const { branchIds } = await getScope(userId);
  return repository.listProcurementApprovalHistory({
    branchIds,
    limit: query.limit,
  });
}

export { listProcurementApprovalHistory };
