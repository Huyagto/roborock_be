function parseOptionalDate(value, { endOfDay = false } = {}) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  if (!raw) return null;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw { status: 400, code: "VALIDATION_ERROR", message: `Invalid date value: ${raw}` };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    parsed.setUTCHours(endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
  }
  return parsed;
}

export { parseOptionalDate };
