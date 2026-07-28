import { normalizeText } from "@/modules/client/service/client-service.helpers.js";
import { SUPPORT_INTENT_RULES } from "./client-support.constants.js";
import { extractOrderCodeCandidates } from "./client-support-matching.rules.js";

function inferSupportIntent(message) {
  const normalizedMessage = normalizeText(message);
  let bestType = "GENERAL";
  let bestScore = 0;

  SUPPORT_INTENT_RULES.forEach((rule) => {
    const score = rule.keywords.reduce(
      (total, keyword) => total + (normalizedMessage.includes(keyword) ? 1 : 0),
      0,
    );
    if (score > bestScore) {
      bestType = rule.type;
      bestScore = score;
    }
  });

  return bestType;
}

function scoreIntentStrength(message, type) {
  const normalizedMessage = normalizeText(message);
  const rule = SUPPORT_INTENT_RULES.find((item) => item.type === type);
  if (!rule) return 0;

  return rule.keywords.reduce(
    (total, keyword) => total + (normalizedMessage.includes(keyword) ? 1 : 0),
    0,
  );
}

function detectRuleBasedMissingFields({
  type,
  message,
  matchedOrder,
  matchedProduct,
}) {
  const normalizedMessage = normalizeText(message);
  const missingFields = [];

  const hasPurchaseTimeHint =
    /\b(ngay|thang|nam|tuan|hom qua|hom nay|vua mua|moi mua|\d{1,2}\/\d{1,2}|\d{4})\b/i.test(normalizedMessage);
  const hasIssueDetailsHint =
    normalizedMessage.length >= 18
    && /(?:loi|hong|khong|bao|on|sac|hut|giao|thanh toan|bao hanh|tu van|phan anh)/.test(normalizedMessage);
  const hasProductHint =
    /(?:robot|dock|phu kien|model|qrevo|saros|q7|maxv|h5|s8|s7|dyad)/.test(normalizedMessage);

  if (type === "ORDER_SUPPORT" && !matchedOrder) {
    if (!extractOrderCodeCandidates(message).length) missingFields.push("ORDER_REFERENCE");
    if (!hasPurchaseTimeHint) missingFields.push("PURCHASE_TIME");
  }

  if (type === "PRODUCT_FAULT" || type === "WARRANTY") {
    if (!matchedOrder) {
      missingFields.push("ORDER_REFERENCE");
      if (!hasPurchaseTimeHint) missingFields.push("PURCHASE_TIME");
    }

    if (!matchedProduct && !hasProductHint) {
      missingFields.push("PRODUCT_NAME");
    }

    if (!hasIssueDetailsHint) {
      missingFields.push("ISSUE_DETAILS");
    }
  }

  return [...new Set(missingFields)];
}

function buildRuleBasedFollowUpQuestion(type, missingFields = []) {
  if (missingFields.includes("ORDER_REFERENCE")) {
    if (type === "ORDER_SUPPORT") {
      return "Bạn gửi thêm giúp mình mã đơn, thời gian mua gần đúng hoặc tên sản phẩm trong đơn để mình tra nhanh hơn nhé.";
    }

    return "Bạn gửi thêm giúp mình mã đơn, thời gian mua gần đúng hoặc tên sản phẩm/model để mình kiểm tra đúng thiết bị nhé.";
  }

  if (missingFields.includes("PRODUCT_NAME")) {
    return "Bạn cho mình biết cụ thể sản phẩm nào đang cần hỗ trợ nhé: robot, dock hay phụ kiện?";
  }

  if (missingFields.includes("ISSUE_DETAILS")) {
    return "Bạn mô tả rõ hơn giúp mình lỗi đang gặp hoặc tình trạng cần hỗ trợ nhé.";
  }

  if (missingFields.includes("PURCHASE_TIME")) {
    return "Bạn nhớ giúp mình thời gian mua gần đúng để mình đối chiếu đơn hàng nhanh hơn nhé.";
  }

  return "";
}

export {
  buildRuleBasedFollowUpQuestion,
  detectRuleBasedMissingFields,
  inferSupportIntent,
  scoreIntentStrength,
};
