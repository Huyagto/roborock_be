import prisma from "../src/config/prisma.js";

const applyChanges = process.argv.includes("--apply");

const candidates = await prisma.afterSalesCase.findMany({
  where: {
    type: "WARRANTY",
    status: { not: "COMPLETED" },
    faultyProduct: {
      is: {
        inventoryTransactions: {
          some: { type: "WARRANTY_REPLACEMENT_OUT" },
        },
      },
    },
  },
  include: {
    faultyProduct: {
      include: { inventoryTransactions: { orderBy: { createdAt: "asc" } } },
    },
  },
  orderBy: { id: "asc" },
});

const eligible = candidates.filter((item) => {
  const movementTypes = new Set(item.faultyProduct?.inventoryTransactions.map((movement) => movement.type));
  return movementTypes.has("CUSTOMER_RETURN_RECEIPT")
    && movementTypes.has("WARRANTY_REPLACEMENT_OUT")
    && item.resolutionType === "REPLACEMENT";
});

console.log(`[warranty-reconcile] mode=${applyChanges ? "APPLY" : "DRY_RUN"} candidates=${candidates.length} eligible=${eligible.length}`);

for (const item of eligible) {
  const outbound = item.faultyProduct.inventoryTransactions.find((movement) => movement.type === "WARRANTY_REPLACEMENT_OUT");
  console.log(`[warranty-reconcile] ${item.code} case=${item.id} actor=${outbound.createdBy}`);
  if (!applyChanges) continue;

  await prisma.$transaction(async (tx) => {
    const changed = await tx.afterSalesCase.updateMany({
      where: { id: item.id, status: item.status, version: item.version },
      data: { status: "COMPLETED", completedBy: outbound.createdBy, completedAt: outbound.createdAt, version: { increment: 1 } },
    });
    if (changed.count !== 1) throw new Error(`Case ${item.id} changed while reconciling`);
    await tx.afterSalesHistory.create({ data: { caseId: item.id, fromStatus: item.status, toStatus: "COMPLETED", changedBy: outbound.createdBy, note: "Reconciled from complete warranty inventory movement evidence", metadata: { faultyProductId: item.faultyProduct.id } } });
    await tx.auditLog.create({ data: { userId: outbound.createdBy, module: "warranty", action: "warranty.replacement_reconciled", description: `Reconciled ${item.code} without changing inventory`, oldValue: { status: item.status }, newValue: { status: "COMPLETED", faultyProductId: item.faultyProduct.id } } });
  });
}

if (candidates.length !== eligible.length) console.log(`[warranty-reconcile] skipped=${candidates.length - eligible.length}; incomplete evidence was not modified`);
await prisma.$disconnect();
