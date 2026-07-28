import { pagination } from "@/shared/utils/pagination.js";

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .replace(/\u0110/g, "D")
    .toLowerCase()
    .trim();
}

export { normalizeText, pagination, toNumber };
