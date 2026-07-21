import prisma from "../src/config/prisma.js";
import { buildDeviceCode } from "../src/shared/domain/device-code.js";

function buildTargets(sourceType, items) {
  return items.flatMap((item) => Array.from({ length: Number(item.quantity || 0) }, (_, unitIndex) => ({
    serialNumber: buildDeviceCode(sourceType, item.id, unitIndex),
    productId: item.productId,
    receiptItemId: null,
    orderItemId: sourceType === "ONLINE" ? item.id : null,
    posOrderItemId: sourceType === "POS" ? item.id : null,
  })));
}

async function main() {
  const [onlineItems, posItems] = await Promise.all([
    prisma.orderItem.findMany({
      where: { order: { status: "DELIVERED" } },
      select: { id: true, productId: true, quantity: true },
    }),
    prisma.posOrderItem.findMany({
      where: { posOrder: { status: "COMPLETED" } },
      select: { id: true, productId: true, quantity: true },
    }),
  ]);

  const targets = [
    ...buildTargets("ONLINE", onlineItems),
    ...buildTargets("POS", posItems),
  ];
  const targetByCode = new Map(targets.map((target) => [target.serialNumber, target]));
  const existing = await prisma.productSerial.findMany({
    where: { serialNumber: { in: [...targetByCode.keys()] } },
    select: { serialNumber: true, productId: true, orderItemId: true, posOrderItemId: true },
  });

  for (const row of existing) {
    const target = targetByCode.get(row.serialNumber);
    const matches = row.productId === target.productId
      && row.orderItemId === target.orderItemId
      && row.posOrderItemId === target.posOrderItemId;
    if (!matches) throw new Error(`Device code conflict: ${row.serialNumber}`);
  }

  const existingCodes = new Set(existing.map((row) => row.serialNumber));
  const missing = targets.filter((target) => !existingCodes.has(target.serialNumber));
  const result = missing.length
    ? await prisma.productSerial.createMany({ data: missing, skipDuplicates: true })
    : { count: 0 };

  const multiUnitItems = [...onlineItems.map((item) => ({ sourceType: "ONLINE", ...item })),
    ...posItems.map((item) => ({ sourceType: "POS", ...item }))]
    .filter((item) => item.quantity > 1)
    .map((item) => ({
      sourceType: item.sourceType,
      itemId: item.id,
      quantity: item.quantity,
      deviceCodes: Array.from(
        { length: item.quantity },
        (_, unitIndex) => buildDeviceCode(item.sourceType, item.id, unitIndex),
      ),
    }));

  console.log(JSON.stringify({
    eligibleOnlineItems: onlineItems.length,
    eligiblePosItems: posItems.length,
    expectedDeviceCodes: targets.length,
    existingDeviceCodes: existing.length,
    createdDeviceCodes: result.count,
    multiUnitItems,
  }, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
