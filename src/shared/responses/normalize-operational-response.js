const EXACT_TEXT_REPLACEMENTS = new Map([
  ["Chi Nh?nh B?n Nghé", "Chi Nhánh Bến Nghé"],
  ["Chi Nh?nh T?n H?ng", "Chi Nhánh Tân Hưng"],
  ["Kho Chi Nh?nh B?n Nghé", "Kho Chi Nhánh Bến Nghé"],
  ["Kho Chi Nh?nh T?n H?ng", "Kho Chi Nhánh Tân Hưng"],
  ["Ph??ng B?n Nghé", "Phường Bến Nghé"],
  ["Ph??ng T?n H?ng", "Phường Tân Hưng"],
  ["Th?nh ph? H? Ch? Minh", "Thành phố Hồ Chí Minh"],
]);

const SUBSTRING_REPLACEMENTS = [
  ["Chi Nh?nh", "Chi Nhánh"],
  ["Kho Chi Nh?nh", "Kho Chi Nhánh"],
  ["T?n H?ng", "Tân Hưng"],
  ["B?n Nghé", "Bến Nghé"],
  ["Ph??ng", "Phường"],
  ["Th?nh ph?", "Thành phố"],
  ["H? Ch? Minh", "Hồ Chí Minh"],
  ["Nguy?n", "Nguyễn"],
  ["Th?", "Thị"],
];

function normalizeWorkbenchText(value) {
  if (typeof value !== "string") return value;

  let normalized = EXACT_TEXT_REPLACEMENTS.get(value) || value;
  SUBSTRING_REPLACEMENTS.forEach(([search, replacement]) => {
    if (normalized.includes(search)) {
      normalized = normalized.split(search).join(replacement);
    }
  });

  return normalized;
}

function normalizeObjectShape(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeObjectShape(item));
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalizeObjectShape(item)]),
    );
  }

  return normalizeWorkbenchText(value);
}

export function normalizeWorkbenchResponseData(data) {
  return normalizeObjectShape(data);
}
