function addDays(value, days) {
  const result = new Date(value);
  result.setDate(result.getDate() + days);
  return result;
}

function addMonths(value, months) {
  const result = new Date(value);
  result.setMonth(result.getMonth() + months);
  return result;
}

function coverageStatus(expiresAt, now = new Date()) {
  return new Date(expiresAt) >= now ? "ACTIVE" : "EXPIRED";
}

function resolveMainDeviceWarrantyMonths(snapshotMonths, currentProductMonths = 24) {
  const fallback = Number(currentProductMonths);
  const fallbackMonths = Number.isInteger(fallback) && fallback >= 0 ? fallback : 24;
  if (snapshotMonths === null || snapshotMonths === undefined || snapshotMonths === "") return fallbackMonths;
  const snapshot = Number(snapshotMonths);
  return Number.isInteger(snapshot) && snapshot >= 0 ? snapshot : fallbackMonths;
}

function buildWarrantyCoverage(purchaseAt, mainDeviceMonths = 24, now = new Date()) {
  const normalizedMainDeviceMonths = resolveMainDeviceWarrantyMonths(mainDeviceMonths);
  const exchangeExpiresAt = addDays(purchaseAt, 15);
  const mainDeviceExpiresAt = normalizedMainDeviceMonths > 0
    ? addMonths(purchaseAt, normalizedMainDeviceMonths)
    : null;
  const batteryExpiresAt = addMonths(purchaseAt, 12);
  const accessoryExpiresAt = addMonths(purchaseAt, 6);
  return {
    exchange: { expiresAt: exchangeExpiresAt, status: coverageStatus(exchangeExpiresAt, now) },
    mainDevice: { months: normalizedMainDeviceMonths, expiresAt: mainDeviceExpiresAt, status: normalizedMainDeviceMonths > 0 ? coverageStatus(mainDeviceExpiresAt, now) : "NOT_COVERED" },
    battery: { months: 12, expiresAt: batteryExpiresAt, status: coverageStatus(batteryExpiresAt, now) },
    accessory: { months: 6, expiresAt: accessoryExpiresAt, status: coverageStatus(accessoryExpiresAt, now) },
  };
}

export { addDays, addMonths, buildWarrantyCoverage, coverageStatus, resolveMainDeviceWarrantyMonths };
