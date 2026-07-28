import prisma from "@/config/prisma.js";
import { PROCUREMENT_REQUEST_WORKBENCH_SELECT } from "@/modules/workbench/repository/workbench.selectors.js";

async function listProcurementRequests({ branchIds, status }) {
  return prisma.procurementRequest.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(status ? { status } : {}),
    },
    select: PROCUREMENT_REQUEST_WORKBENCH_SELECT,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

async function buildProcurementSourcingSnapshot(productIds, destinationWarehouseId) {
  const rows = await prisma.inventory.findMany({
    where: { productId: { in: productIds.map(Number) }, warehouseId: { not: Number(destinationWarehouseId) } },
    select: { warehouseId: true, productId: true, availableQuantity: true, reservedQuantity: true, warehouse: { select: { name: true, branch: { select: { id: true, name: true } } } } },
    orderBy: [{ productId: "asc" }, { availableQuantity: "desc" }],
  });
  return {
    capturedAt: new Date().toISOString(),
    destinationWarehouseId: Number(destinationWarehouseId),
    availability: rows.map((row) => ({ ...row, transferableQuantity: Math.max(0, row.availableQuantity - row.reservedQuantity) })),
  };
}

export {
  buildProcurementSourcingSnapshot,
  listProcurementRequests,
};
