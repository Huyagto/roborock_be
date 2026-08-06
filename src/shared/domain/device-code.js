const SOURCE_PREFIX = Object.freeze({ ONLINE: "ONL", POS: "POS" });

function buildDeviceCode(sourceType, itemId, unitIndex) {
  const prefix = SOURCE_PREFIX[sourceType];
  const numericItemId = Number(itemId);
  const numericUnitIndex = Number(unitIndex);
  if (!prefix || !Number.isInteger(numericItemId) || numericItemId <= 0 || !Number.isInteger(numericUnitIndex) || numericUnitIndex < 0) {
    throw new Error("Invalid device code source");
  }
  return `DEV-${prefix}-${String(numericItemId).padStart(6, "0")}-${String(numericUnitIndex + 1).padStart(2, "0")}`;
}

function listDeviceUnits(sourceType, item) {
  const quantity = Math.max(0, Number(item?.quantity || 0));
  const assignedSerials = Array.isArray(item?.serials)
    ? item.serials
      .map((serial) => String(serial?.serialNumber || serial || "").trim())
      .filter(Boolean)
      .slice(0, quantity)
    : [];
  return Array.from({ length: quantity }, (_, unitIndex) => ({
    unitIndex: unitIndex + 1,
    deviceCode: assignedSerials[unitIndex] || buildDeviceCode(sourceType, item.id, unitIndex),
  }));
}

function isDeviceCodeForItem(deviceCode, sourceType, item) {
  return listDeviceUnits(sourceType, item).some((unit) => unit.deviceCode === String(deviceCode || "").trim());
}

export { buildDeviceCode, isDeviceCodeForItem, listDeviceUnits };
