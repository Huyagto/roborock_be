async function resolveProductSerial(tx, { productId, serialNumber }) {
  const normalized = String(serialNumber || "").trim();
  if (!normalized) return null;
  return tx.productSerial.findFirst({
    where: { serialNumber: normalized, productId: Number(productId) },
    select: { id: true, serialNumber: true, productId: true },
  });
}

async function recordProductSerialHistory(tx, {
  current,
  eventType,
  status,
  actorId,
  description,
  serviceProvider,
  repairCost,
  metadata,
}) {
  const serial = current.productSerialId
    ? { id: Number(current.productSerialId) }
    : await resolveProductSerial(tx, {
      productId: current.productId,
      serialNumber: current.actualSerialNumber || current.serialNumber,
    });
  if (!serial) return null;

  if (!current.productSerialId) {
    await tx.afterSalesCase.update({
      where: { id: Number(current.id) },
      data: { productSerialId: serial.id },
    });
  }

  return tx.productSerialServiceHistory.create({
    data: {
      productSerialId: serial.id,
      afterSalesCaseId: Number(current.id),
      eventType,
      status: status || current.status || null,
      performedBy: actorId ? Number(actorId) : null,
      description: description || null,
      serviceProvider: serviceProvider || null,
      repairCost: repairCost ?? null,
      metadata: metadata || undefined,
    },
  });
}

export { recordProductSerialHistory, resolveProductSerial };
