import env from "@/config/env.js";
import { ROLES } from "@/shared/constants/roles.js";
import { normalizeText } from "@/modules/client/service/client-service.helpers.js";
import { REQUEST_TYPE_VALUES } from "../ticket/client-ticket.constants.js";
import { SUPPORT_ASSISTANT_AI_MODES } from "./client-support.constants.js";
import { scoreIntentStrength } from "./client-support-intent.rules.js";
import { extractOrderCodeCandidates } from "./client-support-matching.rules.js";

function getSupportAssistantAiMode() {
  const mode = String(env.SUPPORT_ASSISTANT_AI_MODE || "ON_DEMAND").trim().toUpperCase();
  return SUPPORT_ASSISTANT_AI_MODES.has(mode) ? mode : "ON_DEMAND";
}

function shouldUseOpenAIForSupport({
  message,
  type,
  matchedOrder,
  matchedProduct,
  missingFields,
}) {
  const mode = getSupportAssistantAiMode();
  if (mode === "DISABLED") return false;
  if (mode === "ALWAYS") return true;

  const normalizedMessage = normalizeText(message);
  const messageLength = normalizedMessage.length;
  const triggerLength = Math.max(120, Number(env.SUPPORT_ASSISTANT_OPENAI_TRIGGER_CHARS || 220));
  const intentStrength = scoreIntentStrength(message, type);
  const hasMultipleOrderCodes = extractOrderCodeCandidates(message).length > 1;
  const hasManyLines = String(message || "").split("\n").filter(Boolean).length >= 5;
  const unresolvedTechnical = (type === "PRODUCT_FAULT" || type === "WARRANTY")
    && (!matchedOrder || !matchedProduct);
  const broadGeneralRequest = type === "GENERAL" && messageLength >= 80;

  return (
    hasMultipleOrderCodes
    || hasManyLines
    || messageLength >= triggerLength
    || (missingFields.length >= 2 && unresolvedTechnical && messageLength >= 90)
    || (intentStrength === 0 && messageLength >= 60)
    || broadGeneralRequest
  );
}

function normalizeAssistantIntent(value) {
  const normalizedValue = String(value || "").trim().toUpperCase();
  return REQUEST_TYPE_VALUES.has(normalizedValue) ? normalizedValue : null;
}

function deriveTargetDepartment(type, { orderId = null, productId = null } = {}) {
  if (type === "PRODUCT_FAULT") return ROLES.TECHNICAL_STAFF;
  if (type === "WARRANTY" && orderId && productId) return ROLES.TECHNICAL_STAFF;
  return ROLES.CUSTOMER_SERVICE_STAFF;
}

function deriveAiSuggestedDepartment(type, { orderId = null, productId = null } = {}) {
  return deriveTargetDepartment(type, { orderId, productId }) === ROLES.TECHNICAL_STAFF
    ? ROLES.TECHNICAL_STAFF
    : null;
}

function sanitizeAssistantCustomerSummary(value) {
  const summary = String(value || "").trim();
  if (!summary) return "";

  const normalized = summary.toLowerCase();
  const thirdPersonPrefixes = [
    "khach can",
    "khach dang",
    "khach muon",
    "khách cần",
    "khách đang",
    "khách muốn",
    "customer needs",
    "customer wants",
    "the customer",
  ];

  if (thirdPersonPrefixes.some((prefix) => normalized.startsWith(prefix))) {
    return "";
  }

  return summary;
}

export {
  deriveAiSuggestedDepartment,
  normalizeAssistantIntent,
  sanitizeAssistantCustomerSummary,
  shouldUseOpenAIForSupport,
};
