import prisma from "@/config/prisma.js";

async function resolveTransferDiscrepancy({ transferId, discrepancyId, resolvedBy, resolutionType, resolution, items }) {
  return prisma.$transaction(async (tx) => {
    const discrepancy = await tx.transferDiscrepancy.findFirst({
      where: { id: Number(discrepancyId), transferRequestId: Number(transferId), status: "OPEN" },
      include: { transfer: { include: { items: true } } },
    });
    if (!discrepancy) throw { status: 404, code: "RESOURCE_NOT_FOUND", message: "Open transfer discrepancy not found" };
    const snapshot = Array.isArray(discrepancy.itemSnapshot) ? discrepancy.itemSnapshot : [];
    const required = discrepancy.transfer.items.map((line) => ({ productId: line.productId, missingQuantity: Math.max(0, Number(snapshot.find((row) => Number(row.productId) === line.productId)?.missingQuantity ?? line.missingQuantity ?? 0)) })).filter((line) => line.missingQuantity > 0);
    if (new Set(items.map((item) => Number(item.productId))).size !== items.length || required.length !== items.length || required.some((line) => Number(items.find((item) => Number(item.productId) === line.productId)?.quantity || 0) !== line.missingQuantity)) {
      throw { status: 409, code: "TRANSFER_RESOLUTION_INCOMPLETE", message: "Resolution must cover every missing transfer unit exactly once" };
    }
    for (const input of items) {
      const line = discrepancy.transfer.items.find((row) => row.productId === Number(input.productId));
      const snap = snapshot.find((row) => Number(row.productId) === Number(input.productId));
      const unresolvedMissing = Math.max(0, Number(snap?.missingQuantity ?? line?.missingQuantity ?? 0));
      if (!line || Number(input.quantity) > unresolvedMissing) throw { status: 409, code: "TRANSFER_RESOLUTION_EXCEEDS_MISSING", message: "Resolution quantity exceeds reported missing quantity" };
      const destination = resolutionType === "RETURN_TO_SOURCE" ? discrepancy.transfer.fromWarehouseId : discrepancy.transfer.toWarehouseId;
      if (resolutionType !== "WRITE_OFF_LOSS") {
        await tx.inventory.upsert({
          where: { uq_inventories_wh_prod: { warehouseId: destination, productId: line.productId } },
          update: { availableQuantity: { increment: Number(input.quantity) } },
          create: { warehouseId: destination, productId: line.productId, availableQuantity: Number(input.quantity) },
        });
      }
      await tx.inventoryTransaction.create({ data: {
        warehouseId: destination,
        productId: line.productId,
        type: resolutionType === "WRITE_OFF_LOSS" ? "TRANSFER_LOSS" : resolutionType === "RETURN_TO_SOURCE" ? "TRANSFER_RETURN" : "TRANSFER_FOUND",
        quantity: Number(input.quantity),
        transferRequestId: Number(transferId),
        createdBy: Number(resolvedBy),
      } });
    }
    const updated = await tx.transferDiscrepancy.update({
      where: { id: discrepancy.id },
      data: { status: "RESOLVED", resolvedBy: Number(resolvedBy), resolutionType, resolutionItems: items, resolution, resolvedAt: new Date() },
    });
    const remaining = await tx.transferDiscrepancy.count({ where: { transferRequestId: Number(transferId), status: "OPEN" } });
    if (!remaining) await tx.transferRequest.update({ where: { id: Number(transferId) }, data: { status: "COMPLETED", completedAt: new Date(), version: { increment: 1 } } });
    return updated;
  });
  return result;
}

export { resolveTransferDiscrepancy };
