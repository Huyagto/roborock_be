import * as repo from "@/modules/procurement/repository/procurement.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { getRoleName, getScope } from "@/modules/procurement/service/procurement-scope.service.js";
import { assertRole } from "@/modules/procurement/domain/procurement.policy.js";

async function getProcurementSourcingOptions(userId, id) {
  const scope = await getScope(userId);
  const roleName = getRoleName(scope);
  assertRole(roleName, [ROLES.OPERATIONS_MANAGER, ROLES.SYSTEM_ADMIN], "Only operations can review procurement sourcing");

  const requests = await repo.listProcurementRequests({ branchIds: scope.branchIds, status: undefined });
  const existed = requests.find((item) => Number(item.id) === Number(id));
  if (!existed) throw { status: 404, message: "Không tìm thấy yêu cầu nhập hàng", code: "RESOURCE_NOT_FOUND" };

  const snapshot = await repo.buildProcurementSourcingSnapshot(
    (existed.items || []).map((item) => item.product?.id || item.productId),
    existed.warehouse.id,
  );

  return {
    ...snapshot,
    availability: snapshot.availability.filter((row) => Number(row.transferableQuantity || 0) > 0),
    eligibleSources: getEligibleProcurementSources(existed, snapshot),
  };
}

function getEligibleProcurementSources(request, snapshot) {
  const requiredItems = (request.items || []).map((item) => ({
    productId: Number(item.product?.id || item.productId),
    product: item.product,
    requiredQuantity: Number(item.quantity || 0),
  }));
  const grouped = new Map();

  for (const row of snapshot.availability || []) {
    const warehouseId = Number(row.warehouseId);
    if (!grouped.has(warehouseId)) {
      grouped.set(warehouseId, {
        warehouseId,
        warehouse: row.warehouse,
        availabilityByProduct: new Map(),
      });
    }
    grouped.get(warehouseId).availabilityByProduct.set(Number(row.productId), row);
  }

  return [...grouped.values()]
    .filter((source) => requiredItems.every((item) => (
      Number(source.availabilityByProduct.get(item.productId)?.transferableQuantity || 0) >= item.requiredQuantity
    )))
    .map((source) => ({
      warehouseId: source.warehouseId,
      warehouse: source.warehouse,
      items: requiredItems.map((item) => ({
        productId: item.productId,
        product: item.product,
        requiredQuantity: item.requiredQuantity,
        transferableQuantity: Number(source.availabilityByProduct.get(item.productId)?.transferableQuantity || 0),
      })),
    }));
}

async function createProcurementInternalTransfer(userId, id, payload) {
  const scope = await getScope(userId);
  const roleName = getRoleName(scope);
  assertRole(roleName, [ROLES.OPERATIONS_MANAGER, ROLES.SYSTEM_ADMIN], "Chỉ OPS được chọn nguồn và tạo yêu cầu chuyển kho");

  const requests = await repo.listProcurementRequests({ branchIds: scope.branchIds, status: undefined });
  const existed = requests.find((item) => Number(item.id) === Number(id));
  if (!existed) throw { status: 404, message: "Không tìm thấy yêu cầu nhập hàng", code: "RESOURCE_NOT_FOUND" };
  if (!["SUPERVISOR_APPROVED", "OPS_REVIEWING"].includes(String(existed.status))) {
    throw { status: 409, message: "Yêu cầu này không còn chờ OPS chọn nguồn", code: "INVALID_WORKFLOW_STATE" };
  }

  const snapshot = await repo.buildProcurementSourcingSnapshot(
    (existed.items || []).map((item) => item.product?.id || item.productId),
    existed.warehouse.id,
  );
  const source = getEligibleProcurementSources(existed, snapshot)
    .find((item) => Number(item.warehouseId) === Number(payload.sourceWarehouseId));
  if (!source) {
    throw { status: 409, message: "Chi nhánh đã chọn không còn đủ toàn bộ số lượng yêu cầu. Hãy kiểm tra lại nguồn hàng", code: "INSUFFICIENT_INTERNAL_STOCK" };
  }

  const result = await repo.createProcurementInternalTransfer({
    procurementRequestId: existed.id,
    sourceWarehouseId: source.warehouseId,
    actorId: userId,
    sourcingSnapshot: snapshot,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "procurement.internal-transfer.create",
    description: `Created transfer #${result.transfer.id} from procurement request #${existed.id}`,
    oldValue: { status: existed.status },
    newValue: { status: result.procurementRequest.status, transferId: result.transfer.id, sourceWarehouseId: source.warehouseId },
  });

  return result;
}

export {
  createProcurementInternalTransfer,
  getProcurementSourcingOptions,
};
