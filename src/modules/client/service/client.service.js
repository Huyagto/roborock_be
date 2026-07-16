import {
  getCategoryBySlug,
  getPageSection,
  getProductBySlug,
  listBanners,
  listCategories,
  listPageSections,
  listProducts,
  listVideos,
} from "@/modules/client/service/client-catalog.service.js";
import prisma from "@/config/prisma.js";
import {
  listBranches,
  resolveNearestBranchForCustomerTicket,
  resolveNearestBranchForOrder,
} from "@/modules/client/service/client-location.service.js";
import env from "@/config/env.js";
import { uploadImage, uploadVideo } from "@/config/cloudinary.js";
import { ROLES } from "@/shared/constants/roles.js";
import { estimateShippingFee } from "@/shared/services/shipping.service.js";
import { calculateFee as calculateGhnFee } from "@/modules/shipping/service/ghn.service.js";
import { getGhnShopId } from "@/modules/shipping/service/shipping.service.js";
import { resolveAdministrativeAddressToGhn } from "@/modules/shipping/service/admin-address-mapper.service.js";
import { analyzeSupportMessageWithOpenAI } from "@/shared/services/openai.service.js";
import { normalizeText, pagination, toNumber } from "@/modules/client/service/client-service.helpers.js";

const REQUEST_TYPE_VALUES = new Set([
  "GENERAL",
  "ORDER_SUPPORT",
  "PRODUCT_FAULT",
  "WARRANTY",
  "FEEDBACK",
]);

const TECHNICAL_TICKET_TYPES = new Set(["PRODUCT_FAULT", "WARRANTY"]);
const TECHNICAL_ELIGIBLE_STATUSES = new Set([
  "SHIPPING",
  "DELIVERED",
  "COMPLETED",
  "RECEIVED",
]);

const CUSTOMER_TICKET_SOURCES = {
  AI_ASSISTANT: "AI_ASSISTANT",
  CUSTOMER_FORM: "CUSTOMER_FORM",
  AI_ASSISTANT_FALLBACK: "AI_ASSISTANT_FALLBACK",
};

const SUPPORT_INTENT_RULES = [
  { type: "WARRANTY", keywords: ["bao hanh", "warranty", "yeu cau bao hanh"] },
  { type: "PRODUCT_FAULT", keywords: ["bao loi", "loi", "hong", "khong hoat dong", "khong chay", "khong sac"] },
  { type: "ORDER_SUPPORT", keywords: ["don hang", "giao hang", "ship", "thanh toan", "huy don", "chua nhan"] },
  { type: "FEEDBACK", keywords: ["gop y", "phan hoi", "danh gia", "feedback"] },
];

const ASSISTANT_KNOWLEDGE_TOPICS = {
  GENERAL_HELP: "GENERAL_HELP",
  PRODUCT_ADVICE: "PRODUCT_ADVICE",
  WARRANTY_POLICY: "WARRANTY_POLICY",
  ORDER_GUIDANCE: "ORDER_GUIDANCE",
};

const SUPPORT_ASSISTANT_AI_MODES = new Set(["DISABLED", "ON_DEMAND", "ALWAYS"]);

function parseOptionalDate(value, { endOfDay = false } = {}) {
  if (value == null || value === "") return null;

  const raw = String(value).trim();
  if (!raw) return null;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw {
      status: 400,
      code: "VALIDATION_ERROR",
      message: `Invalid date value: ${raw}`,
    };
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    if (endOfDay) {
      parsed.setUTCHours(23, 59, 59, 999);
    } else {
      parsed.setUTCHours(0, 0, 0, 0);
    }
  }

  return parsed;
}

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

function getSupportAssistantAiMode() {
  const mode = String(env.SUPPORT_ASSISTANT_AI_MODE || "ON_DEMAND").trim().toUpperCase();
  return SUPPORT_ASSISTANT_AI_MODES.has(mode) ? mode : "ON_DEMAND";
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

function detectAssistantKnowledgeTopic(message, type) {
  const normalizedMessage = normalizeText(message);

  if (
    /^(?:ban la ai|ai vay|gioi thieu|ban lam duoc gi|co the lam gi|ho tro duoc gi)\b/.test(normalizedMessage)
  ) {
    return ASSISTANT_KNOWLEDGE_TOPICS.GENERAL_HELP;
  }

  if (
    /(?:san pham|model|mau nao|tu van|goi y|so sanh|chon mua|phu hop|robot hut bui|may hut bui|dock|phu kien)/.test(normalizedMessage)
    && type === "GENERAL"
  ) {
    return ASSISTANT_KNOWLEDGE_TOPICS.PRODUCT_ADVICE;
  }

  if (
    /(?:chinh sach bao hanh|dieu kien bao hanh|thoi han bao hanh|bao hanh bao lau|duoc bao hanh)/.test(normalizedMessage)
    && type === "GENERAL"
  ) {
    return ASSISTANT_KNOWLEDGE_TOPICS.WARRANTY_POLICY;
  }

  if (
    /(?:kiem tra don|tra cuu don|ma don|giao hang khi nao|thanh toan the nao)/.test(normalizedMessage)
    && type === "GENERAL"
  ) {
    return ASSISTANT_KNOWLEDGE_TOPICS.ORDER_GUIDANCE;
  }

  return ASSISTANT_KNOWLEDGE_TOPICS.GENERAL_HELP;
}

function shouldAutoCreateTicket({
  type,
  knowledgeTopic,
  needsMoreInfo,
  matchedOrder,
  matchedProduct,
  message,
}) {
  if (needsMoreInfo) return false;

  if (type === "ORDER_SUPPORT") return true;
  if (type === "FEEDBACK") return true;
  if (type === "PRODUCT_FAULT") return true;
  if (type === "WARRANTY" && matchedOrder && matchedProduct) return true;

  const normalizedMessage = normalizeText(message);
  const explicitEscalation =
    /(?:tao ticket|mo ticket|gui yeu cau|khieu nai|phan anh|bao loi|can nhan vien|can ho tro truc tiep)/.test(normalizedMessage);

  if (explicitEscalation) return true;

  if (
    type === "GENERAL"
    && [
      ASSISTANT_KNOWLEDGE_TOPICS.PRODUCT_ADVICE,
      ASSISTANT_KNOWLEDGE_TOPICS.WARRANTY_POLICY,
      ASSISTANT_KNOWLEDGE_TOPICS.ORDER_GUIDANCE,
      ASSISTANT_KNOWLEDGE_TOPICS.GENERAL_HELP,
    ].includes(knowledgeTopic)
  ) {
    return false;
  }

  return false;
}

function buildKnowledgeAssistantReply({
  knowledgeTopic,
  message,
  matchedOrder,
}) {
  const normalizedMessage = normalizeText(message);

  if (/^(?:ban la ai|ai vay|gioi thieu|ban lam duoc gi|co the lam gi|ho tro duoc gi)\b/.test(normalizedMessage)) {
    return "Mình là trợ lý AI của hệ thống Roborock. Mình có thể tư vấn sản phẩm, gợi ý model phù hợp theo nhu cầu, giải thích chính sách bảo hành, hướng dẫn kiểm tra đơn hàng và khi cần thì tạo ticket để service tiếp nhận. Bạn cứ hỏi tự nhiên, mình sẽ trả lời hoặc chuyển đúng luồng hỗ trợ cho bạn.";
  }

  if (knowledgeTopic === ASSISTANT_KNOWLEDGE_TOPICS.PRODUCT_ADVICE) {
    if (/(?:thu cung|long thu|meo|cho)/.test(normalizedMessage)) {
      return "Mình tư vấn sản phẩm được nhé. Nếu nhà bạn có thú cưng, bạn có thể ưu tiên dòng robot hút bụi có lực hút mạnh, chống rối tóc tốt và dock tự động làm sạch. Bạn muốn mình gợi ý theo diện tích nhà, có thú cưng hay nhu cầu lau sàn kỹ hơn?";
    }

    if (/(?:can ho|chung cu|nha pho|biet thu|dien tich)/.test(normalizedMessage)) {
      return "Mình tư vấn sản phẩm được nhé. Bạn cho mình biết thêm loại nhà, diện tích, có mấy tầng và bạn ưu tiên hút bụi mạnh, lau sạch hay dock tự động để mình gợi ý đúng dòng phù hợp hơn.";
    }

    return "Có nhé, mình có thể tư vấn sản phẩm của hệ thống. Bạn đang muốn tìm robot hút bụi, máy hút bụi lau nhà, dock hay phụ kiện? Nếu có thể, bạn nói thêm nhu cầu như diện tích nhà, có thú cưng, nhiều tóc/rác mịn hay muốn dock tự giặt giẻ để mình gợi ý sát hơn.";
  }

  if (knowledgeTopic === ASSISTANT_KNOWLEDGE_TOPICS.WARRANTY_POLICY) {
    return "Mình có thể tư vấn chính sách bảo hành cho bạn. Bạn muốn hỏi về thời hạn bảo hành, điều kiện được bảo hành, trường hợp từ chối bảo hành hay cần kiểm tra cho một sản phẩm cụ thể?";
  }

  if (knowledgeTopic === ASSISTANT_KNOWLEDGE_TOPICS.ORDER_GUIDANCE) {
    if (matchedOrder?.code) {
      return `Mình thấy bạn có thể đang nói tới đơn ${matchedOrder.code}. Nếu bạn muốn mình hỗ trợ xử lý trực tiếp cho đơn này thì mình có thể tiếp tục hỏi thêm để tạo yêu cầu luôn.`;
    }

    return "Mình có thể hỗ trợ phần đơn hàng nhé. Nếu bạn muốn tra cứu chính xác hơn, bạn gửi thêm mã đơn, thời gian mua hoặc tên sản phẩm trong đơn để mình hướng dẫn đúng hơn.";
  }

  return "Mình có thể hỗ trợ theo nhiều hướng trong hệ thống như tư vấn sản phẩm, hướng dẫn bảo hành, kiểm tra đơn hàng hoặc tạo yêu cầu cho service. Bạn cứ hỏi tự nhiên, mình sẽ nhận diện đúng ngữ cảnh rồi hỗ trợ tiếp.";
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

function buildAssistantSubject({ type, matchedProduct, matchedOrder, message }) {
  const shortMessage = String(message || "").trim().replace(/\s+/g, " ");
  const shortSnippet = shortMessage.length > 90 ? `${shortMessage.slice(0, 87)}...` : shortMessage;
  const productName = matchedProduct?.name || "sản phẩm";

  switch (type) {
    case "WARRANTY":
      return `Yêu cầu bảo hành ${productName}`;
    case "PRODUCT_FAULT":
      return `Báo lỗi ${productName}`;
    case "ORDER_SUPPORT":
      return matchedOrder?.code ? `Hỗ trợ đơn hàng ${matchedOrder.code}` : "Hỗ trợ đơn hàng";
    case "FEEDBACK":
      return "Góp ý dịch vụ";
    default:
      return shortSnippet || "Yêu cầu hỗ trợ khách hàng";
  }
}

function scoreProductMatch(product, normalizedMessage) {
  const productName = normalizeText(product?.name);
  const productSku = normalizeText(product?.sku);
  let score = 0;

  if (productSku && normalizedMessage.includes(productSku)) score += 5;
  if (productName && normalizedMessage.includes(productName)) score += 4;

  productName
    .split(/\s+/)
    .filter((token) => token.length >= 4)
    .forEach((token) => {
      if (normalizedMessage.includes(token)) score += 1;
    });

  return score;
}

function extractOrderCodeCandidates(message) {
  return [...String(message || "").matchAll(/RBV-[A-Z0-9-]+/gi)].map((match) =>
    String(match[0] || "").toUpperCase(),
  );
}

function chooseBestOrderMatch(orders, message, hints = {}) {
  const normalizedMessage = normalizeText(message);
  const orderCodes = [
    ...new Set([
      ...extractOrderCodeCandidates(message),
      ...[]
        .concat(hints?.mentionedOrderCode || [])
        .filter(Boolean)
        .map((item) => String(item).trim().toUpperCase()),
    ]),
  ];
  const normalizedProductHints = []
    .concat(hints?.mentionedProductHints || [])
    .map((item) => normalizeText(item))
    .filter(Boolean);

  const ranked = orders
    .map((order) => {
      let score = 0;
      let matchedProduct = null;
      let matchedProductScore = 0;

      if (orderCodes.includes(String(order.code || "").toUpperCase())) {
        score += 8;
      }

      if (normalizedMessage.includes(String(order.code || "").toLowerCase())) {
        score += 6;
      }

      (order.items || []).forEach((item) => {
        const productScore = scoreProductMatch(
          item.product || {},
          normalizedMessage,
        );
        const hintedScore = normalizedProductHints.reduce((total, hint) => {
          const productName = normalizeText(item.product?.name);
          const productSku = normalizeText(item.product?.sku);

          if (
            (productName && hint.includes(productName)) ||
            (productSku && hint.includes(productSku))
          ) {
            return total + 4;
          }

          return total;
        }, 0);
        const totalProductScore = productScore + hintedScore;

        if (totalProductScore > matchedProductScore) {
          matchedProductScore = totalProductScore;
          matchedProduct = item.product || null;
        }
      });

      score += matchedProductScore;

      return {
        order,
        score,
        matchedProduct,
      };
    })
    .sort((left, right) => right.score - left.score);

  const best = ranked[0];
  if (!best || best.score <= 0) {
    return { matchedOrder: null, matchedProduct: null };
  }

  return {
    matchedOrder: best.order,
    matchedProduct: best.matchedProduct,
  };
}

async function listCustomerOrdersForAssistant(customerId, db = prisma) {
  return db.order.findMany({
    where: { customerId: Number(customerId) },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: {
      id: true,
      code: true,
      status: true,
      createdAt: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
      items: {
        select: {
          productId: true,
          quantity: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
            },
          },
        },
      },
    },
  });
}

function buildAssistantReply({
  type,
  matchedOrder,
  matchedProduct,
  targetDepartment,
  eligibleForTechnical,
  customerSummary,
  needsMoreInfo = false,
  followUpQuestion = "",
}) {
  const parts = [];

  if (needsMoreInfo) {
    if (customerSummary) {
      parts.push(customerSummary);
    }
    if (followUpQuestion) {
      parts.push(followUpQuestion);
    }
    return parts.join(" ");
  }

  if (matchedOrder) {
    parts.push(`Tôi đã tìm thấy đơn phù hợp ${matchedOrder.code || `#${matchedOrder.id}`}.`);
  }

  if (matchedProduct) {
    parts.push(`Sản phẩm liên quan có thể là ${matchedProduct.name}${matchedProduct.sku ? ` (${matchedProduct.sku})` : ""}.`);
  }

  if (["PRODUCT_FAULT", "WARRANTY"].includes(type)) {
    if (eligibleForTechnical && matchedOrder && matchedProduct) {
      parts.push("Tôi đã có đủ thông tin để tạo ticket và chuyển service tiếp nhận trước, sau đó có thể chuyển kỹ thuật nếu cần.");
    } else {
      parts.push("Tôi đã có thể tạo ticket để service tiếp nhận trước và kiểm tra thêm nếu cần.");
    }
  } else if (targetDepartment === ROLES.CUSTOMER_SERVICE_STAFF) {
    parts.push("Tôi đã có thể tạo ticket để service tiếp nhận cho bạn.");
  }

  return parts.join(" ");
}

async function analyzeSupportAssistant(customerId, payload) {
  const message = String(payload.message || "").trim();
  const orders = await listCustomerOrdersForAssistant(customerId);
  const ruleBasedType = inferSupportIntent(message);
  const initialMatch = chooseBestOrderMatch(orders, message);
  const ruleBasedMissingFields = detectRuleBasedMissingFields({
    type: ruleBasedType,
    message,
    matchedOrder: initialMatch.matchedOrder,
    matchedProduct: initialMatch.matchedProduct,
  });
  const preferOpenAI = shouldUseOpenAIForSupport({
    message,
    type: ruleBasedType,
    matchedOrder: initialMatch.matchedOrder,
    matchedProduct: initialMatch.matchedProduct,
    missingFields: ruleBasedMissingFields,
  });

  let aiAnalysis = null;
  if (preferOpenAI) {
    try {
      aiAnalysis = await analyzeSupportMessageWithOpenAI({
        message,
        orders,
      });
    } catch (error) {
      console.error("OpenAI support assistant fallback:", error?.message || error);
    }
  }

  const inferredType =
    normalizeAssistantIntent(aiAnalysis?.intent) || ruleBasedType;
  const { matchedOrder, matchedProduct } = chooseBestOrderMatch(orders, message, {
    mentionedOrderCode: aiAnalysis?.mentionedOrderCode,
    mentionedProductHints: aiAnalysis?.mentionedProductHints,
  });
  const effectiveMissingFields = aiAnalysis
    ? Array.isArray(aiAnalysis?.missingFields)
      ? aiAnalysis.missingFields
      : []
    : detectRuleBasedMissingFields({
        type: inferredType,
        message,
        matchedOrder,
        matchedProduct,
      });
  const eligibleForTechnical =
    !!matchedOrder &&
    !!matchedProduct &&
    TECHNICAL_ELIGIBLE_STATUSES.has(String(matchedOrder.status || "").toUpperCase());

  const draftType = inferredType;
  const draftOrderId = matchedOrder?.id ? Number(matchedOrder.id) : null;
  const draftProductId = matchedProduct?.id ? Number(matchedProduct.id) : null;
  const branchId = matchedOrder?.branchId ? Number(matchedOrder.branchId) : null;
  const aiSuggestedDepartment = eligibleForTechnical
    ? deriveAiSuggestedDepartment(draftType, {
        orderId: draftOrderId,
        productId: draftProductId,
      })
    : null;
  const sanitizedCustomerSummary = sanitizeAssistantCustomerSummary(
    aiAnalysis?.customerSummary,
  );
  const subject = String(aiAnalysis?.suggestedSubject || "").trim() || buildAssistantSubject({
    type: draftType,
    matchedProduct,
    matchedOrder,
    message,
  });
  const normalizedSuggestedMessage = String(aiAnalysis?.suggestedMessage || "").trim();
  const targetDepartment = ROLES.CUSTOMER_SERVICE_STAFF;
  const fallbackConfidence = matchedOrder && matchedProduct
    ? 0.94
    : matchedOrder
      ? 0.84
      : inferredType !== "GENERAL"
        ? 0.72
        : 0.58;
  const aiConfidence = Number(aiAnalysis?.confidence);
  const confidence =
    Number.isFinite(aiConfidence) && aiConfidence >= 0 && aiConfidence <= 1
      ? Math.max(
          fallbackConfidence,
          Math.min(0.98, Math.round(aiConfidence * 100) / 100),
        )
      : fallbackConfidence;
  const ruleBasedNeedsMoreInfo = effectiveMissingFields.length > 0;
  const aiNeedsMoreInfo = aiAnalysis ? Boolean(aiAnalysis?.needsMoreInfo) : ruleBasedNeedsMoreInfo;
  const followUpQuestion = String(
    aiAnalysis?.followUpQuestion
      || buildRuleBasedFollowUpQuestion(inferredType, effectiveMissingFields)
      || "",
  ).trim();
  const missingFields = effectiveMissingFields;
  const knowledgeTopic = detectAssistantKnowledgeTopic(message, inferredType);
  const shouldCreateTicket = shouldAutoCreateTicket({
    type: inferredType,
    knowledgeTopic,
    needsMoreInfo: aiNeedsMoreInfo,
    matchedOrder,
    matchedProduct,
    message,
  });
  const analysisSource = aiAnalysis
    ? "openai+db"
    : preferOpenAI
      ? "openai-fallback-rules+db"
      : "rules+db";
  const assistantReply = aiNeedsMoreInfo
    ? buildAssistantReply({
        type: draftType,
        matchedOrder,
        matchedProduct,
        targetDepartment: aiSuggestedDepartment || targetDepartment,
        eligibleForTechnical,
        customerSummary: sanitizedCustomerSummary,
        needsMoreInfo: aiNeedsMoreInfo,
        followUpQuestion,
      })
    : shouldCreateTicket
      ? buildAssistantReply({
          type: draftType,
          matchedOrder,
          matchedProduct,
          targetDepartment: aiSuggestedDepartment || targetDepartment,
          eligibleForTechnical,
          customerSummary: sanitizedCustomerSummary,
          needsMoreInfo: false,
          followUpQuestion: "",
        })
      : buildKnowledgeAssistantReply({
          knowledgeTopic,
          message,
          matchedOrder,
          matchedProduct,
        });

  return {
    reply: assistantReply,
    intent: inferredType,
    confidence,
    customerSummary: sanitizedCustomerSummary || message,
    targetDepartment,
    analysisSource,
    mentionedOrderCode: aiAnalysis?.mentionedOrderCode || null,
    mentionedProductHints: Array.isArray(aiAnalysis?.mentionedProductHints) ? aiAnalysis.mentionedProductHints : [],
    needsMoreInfo: aiNeedsMoreInfo,
    followUpQuestion: followUpQuestion || null,
    missingFields,
    knowledgeTopic,
    shouldCreateTicket,
    recommendedAction: aiNeedsMoreInfo
      ? "ASK_FOLLOW_UP"
      : shouldCreateTicket
        ? "CREATE_TICKET"
        : "RESPOND_ONLY",
    verification: {
      matchedOrder: matchedOrder
        ? {
            id: matchedOrder.id,
            code: matchedOrder.code,
            status: matchedOrder.status,
            branchId: matchedOrder.branch?.id || matchedOrder.branchId || null,
            branchName: matchedOrder.branch?.name || null,
          }
        : null,
      matchedProduct: matchedProduct
        ? {
            id: matchedProduct.id,
            name: matchedProduct.name,
            sku: matchedProduct.sku,
          }
        : null,
      eligibleForTechnical,
      aiSuggestedDepartment,
      aiReason: aiAnalysis?.reason || (preferOpenAI
        ? "OpenAI không khả dụng hoặc không cần thiết, dùng rule-based + DB"
        : "Rule-based + DB"),
    },
    suggestedTicket: {
      type: draftType,
      subject,
      message: normalizedSuggestedMessage || message,
      orderId: draftOrderId,
      productId: draftProductId,
      branchId,
    },
  };
}

async function findServiceStaffRecipients(tx, branchId) {
  const branchScopedStaff = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
      branchStaffs: { some: { branchId: Number(branchId) } },
    },
    select: { id: true },
  });

  if (branchScopedStaff.length) return branchScopedStaff;

  return tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
    },
    select: { id: true },
  });
}

async function notifyServiceStaffForOnlineOrder(tx, order) {
  const recipients = await findServiceStaffRecipients(tx, order.branchId);
  if (!recipients.length) return;

  await tx.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      title: `Đơn online mới #${order.id}`,
      message: [
        `${order.customer?.fullName || order.customer?.email || "Khách hàng"} vừa tạo đơn online`,
        `Chi nhánh: ${order.branch?.name || "Chưa xác định"}`,
        `Tổng tiền: ${new Intl.NumberFormat("vi-VN").format(toNumber(order.totalAmount))} đ`,
      ].join(" • "),
    })),
  });
}

function generateOrderCode(id, createdAt = new Date()) {
  const baseDate = createdAt instanceof Date ? createdAt : new Date(createdAt);
  const datePart = [
    baseDate.getFullYear(),
    String(baseDate.getMonth() + 1).padStart(2, "0"),
    String(baseDate.getDate()).padStart(2, "0"),
  ].join("");
  const raw = `${id}-${baseDate.toISOString()}`;
  let hash = 0;
  for (let index = 0; index < raw.length; index += 1) {
    hash = (hash * 33 + raw.charCodeAt(index)) % 2176782336;
  }
  const suffix = hash.toString(36).toUpperCase().padStart(6, "0").slice(-6);
  return `RBV-${datePart}-${suffix}`;
}

async function createOnlineOrder(customerId, payload) {
  const products = await prisma.product.findMany({
    where: {
      id: { in: payload.items.map((item) => Number(item.productId)) },
      status: "ACTIVE",
      displayStatus: "ACTIVE",
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      sku: true,
      priceOnline: true,
      weight: true,
    },
  });
  const productMap = new Map(
    products.map((product) => [product.id, product]),
  );

  if (productMap.size !== payload.items.length) {
    throw {
      status: 400,
      code: "PRODUCT_NOT_AVAILABLE",
      message: "Some products are not available",
    };
  }

  const orderItems = payload.items.map((item) => {
    const product = productMap.get(Number(item.productId));
    return {
      productId: Number(item.productId),
      quantity: Number(item.quantity),
      price: toNumber(product.priceOnline),
    };
  });

  const selectedBranch = await resolveNearestBranchForOrder({
    items: orderItems,
    shipping: payload.shipping,
    db: prisma,
  });

  const subtotal = orderItems.reduce(
    (sum, item) => sum + item.quantity * item.price,
    0,
  );
  let shippingFee = estimateShippingFee({
    branch: selectedBranch,
    destination: payload.shipping,
  });
  const resolvedShippingAddress =
    payload.shipping.districtId && payload.shipping.wardCode
      ? {
          toDistrictId: payload.shipping.districtId,
          toWardCode: payload.shipping.wardCode,
        }
      : await resolveAdministrativeAddressToGhn({
          provinceCode: payload.shipping.provinceId,
          provinceName: payload.shipping.provinceName,
          wardCode: payload.shipping.wardCode,
          wardName: payload.shipping.wardName,
        }).catch(() => null);

  if (resolvedShippingAddress) {
    try {
      const weight = orderItems.reduce((sum, item) => {
        const productWeight = Number(
          productMap.get(item.productId)?.weight || 0,
        );
        return (
          sum +
          (Number.isFinite(productWeight) ? productWeight * item.quantity : 0)
        );
      }, 0);
      const feeResult = await calculateGhnFee(getGhnShopId(selectedBranch), {
        ...resolvedShippingAddress,
        serviceTypeId: 2,
        insuranceValue: Math.max(0, Math.round(subtotal)),
        weight: weight > 0 ? Math.ceil(weight) : 3000,
        length: 30,
        width: 30,
        height: 30,
      });
      shippingFee = Number(feeResult.fee);
    } catch (error) {
      console.warn("GHN order fee failed, fallback to local estimate", {
        branchEmail: selectedBranch.email,
        reason: error?.message || String(error),
      });
    }
  }

  const totalAmount = subtotal + shippingFee;
  const shippingAddress = [
    payload.shipping.name,
    payload.shipping.phone,
    payload.shipping.email,
    payload.shipping.address,
  ]
    .filter(Boolean)
    .join(" | ");

  return prisma.$transaction(async (tx) => {

    const temporaryOrderCode = `TMP-${customerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const createdOrder = await tx.order.create({
      data: {
        customerId: Number(customerId),
        code: temporaryOrderCode,
        branchId: Number(selectedBranch.id),
        shippingAddress,
        paymentMethod: payload.paymentMethod,
        status: "PENDING_CONFIRMATION",
        totalAmount,
        shippingFee,
        note: payload.note || null,
        items: { create: orderItems },
        ...(payload.paymentMethod === "COD"
          ? {
              payments: {
                create: { method: "COD", amount: totalAmount, status: "PENDING" },
              },
            }
          : {}),
      },
      select: { id: true, createdAt: true },
    });
    const orderCode = generateOrderCode(
      createdOrder.id,
      createdOrder.createdAt,
    );

    const order = await tx.order.update({
      where: { id: createdOrder.id },
      data: { code: orderCode },
      select: {
        id: true,
        code: true,
        branchId: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingProvider: true,
        shippingOrderCode: true,
        trackingUrl: true,
        shippingAddress: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            product: { select: { id: true, name: true, sku: true } },
          },
        },
        payments: {
          select: { id: true, method: true, amount: true, status: true },
        },
      },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        oldStatus: null,
        newStatus: "PENDING_CONFIRMATION",
        changedBy: Number(customerId),
      },
    });

    await notifyServiceStaffForOnlineOrder(tx, order);

    return {
      ...order,
      totalAmount: toNumber(order.totalAmount),
      shippingFee: toNumber(order.shippingFee),
      items: order.items.map((item) => ({
        ...item,
        price: toNumber(item.price),
      })),
      payments: order.payments.map((payment) => ({
        ...payment,
        amount: toNumber(payment.amount),
      })),
    };
  }, { timeout: 15000, maxWait: 10000 });
}

async function getOnlineOrder(customerId, orderId) {
  const order = await prisma.order.findFirst({
    where: {
      id: Number(orderId),
      customerId: Number(customerId),
    },
    select: {
      id: true,
      code: true,
      status: true,
      paymentMethod: true,
      totalAmount: true,
      shippingFee: true,
      shippingProvider: true,
      shippingOrderCode: true,
      trackingUrl: true,
      shippingAddress: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      payments: {
        select: { id: true, method: true, amount: true, status: true },
      },
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              thumbnail: true,
              images: {
                where: { deletedAt: null },
                orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                take: 1,
                select: { imageUrl: true },
              },
            },
          },
        },
      },
    },
  });

  if (!order) {
    throw { status: 404, code: "ORDER_NOT_FOUND", message: "Order not found" };
  }

  return {
    ...order,
    totalAmount: toNumber(order.totalAmount),
    shippingFee: toNumber(order.shippingFee),
    items: order.items.map((item) => ({
      ...item,
      price: toNumber(item.price),
    })),
    payments: order.payments.map((payment) => ({
      ...payment,
      amount: toNumber(payment.amount),
    })),
  };
}

async function listNotifications(customerId, query = {}) {
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));
  const requestedRead = query.unreadOnly === "true" ? false : query.isRead === "true" ? true : query.isRead === "false" ? false : undefined;
  const where = {
    userId: Number(customerId),
    ...(typeof requestedRead === "boolean" ? { isRead: requestedRead } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
  };
  const [items, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      select: { id: true, title: true, message: true, entityType: true, entityId: true, actionUrl: true, metadata: true, isRead: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: Number(customerId), isRead: false } }),
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }, unreadCount };
}

async function markNotificationRead(customerId, id) {
  const notification = await prisma.notification.findFirst({
    where: {
      id: Number(id),
      userId: Number(customerId),
    },
    select: { id: true },
  });

  if (!notification) {
    throw {
      status: 404,
      code: "NOTIFICATION_NOT_FOUND",
      message: "Notification not found",
    };
  }

  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: true },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      entityType: true, entityId: true, actionUrl: true, metadata: true, createdAt: true,
    },
  });
}

async function updateNotificationStatus(customerId, id, isRead) {
  const notification = await prisma.notification.findFirst({ where: { id: Number(id), userId: Number(customerId) }, select: { id: true } });
  if (!notification) throw { status: 404, code: "NOTIFICATION_NOT_FOUND", message: "Notification not found" };
  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: Boolean(isRead) },
    select: { id: true, title: true, message: true, entityType: true, entityId: true, actionUrl: true, metadata: true, isRead: true, createdAt: true },
  });
}

async function markAllNotificationsRead(customerId) {
  const result = await prisma.notification.updateMany({ where: { userId: Number(customerId), isRead: false }, data: { isRead: true } });
  return { updatedCount: result.count };
}

function buildCustomerTicketSelect() {
  return {
    id: true,
    type: true,
    status: true,
    subject: true,
    message: true,
    createdAt: true,
    updatedAt: true,
    branch: { select: { id: true, name: true } },
    customer: { select: { id: true, fullName: true, email: true } },
    product: { select: { id: true, name: true, sku: true } },
    order: { select: { id: true, code: true, status: true } },
  };
}

function buildCustomerTicketSelectWithAiFields() {
  return {
    ...buildCustomerTicketSelect(),
    source: true,
    metadata: true,
  };
}

function isMissingCustomerTicketAiColumnError(error) {
  const message = String(error?.message || "");
  return message.includes("customer_tickets")
    && (message.includes("column `source") || message.includes("column `metadata"));
}

async function createCustomerTicketRecord(customerId, payload, options = {}) {
  const type = String(payload.type || "GENERAL").toUpperCase();
  const isTechnicalTicket = TECHNICAL_TICKET_TYPES.has(type);
  const source = String(options.source || CUSTOMER_TICKET_SOURCES.CUSTOMER_FORM).trim();

  if (isTechnicalTicket && !payload.orderId) {
    throw {
      status: 400,
      code: "ORDER_REQUIRED",
      message: "Vui lòng chọn đơn hàng đã mua để tạo báo lỗi hoặc yêu cầu bảo hành.",
    };
  }

  if (isTechnicalTicket && !payload.productId) {
    throw {
      status: 400,
      code: "PRODUCT_REQUIRED",
      message: "Vui lòng chọn sản phẩm cần báo lỗi hoặc yêu cầu bảo hành.",
    };
  }

  let branchId = payload.branchId ? Number(payload.branchId) : null;
  let linkedOrder = null;
  let linkedProduct = null;

  if (payload.orderId) {
    linkedOrder = await prisma.order.findFirst({
      where: {
        id: Number(payload.orderId),
        customerId: Number(customerId),
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        status: true,
        items: {
          select: {
            productId: true,
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
    });

    if (!linkedOrder) {
      throw {
        status: 404,
        code: "ORDER_NOT_FOUND",
        message: "Order not found",
      };
    }
    branchId = linkedOrder.branchId;

    if (
      isTechnicalTicket &&
      !TECHNICAL_ELIGIBLE_STATUSES.has(String(linkedOrder.status || "").toUpperCase())
    ) {
      throw {
        status: 400,
        code: "ORDER_NOT_DELIVERED",
        message: "Chỉ có thể báo lỗi hoặc yêu cầu bảo hành sau khi đơn hàng đã giao thành công.",
      };
    }
  }

  const shouldInferNearestBranch =
    !branchId &&
    !linkedOrder &&
    !payload.orderId &&
    !payload.productId &&
    !isTechnicalTicket;

  if (shouldInferNearestBranch) {
    const nearestBranch = await resolveNearestBranchForCustomerTicket(customerId);
    branchId = nearestBranch?.id ? Number(nearestBranch.id) : null;
  }

  if (linkedOrder && payload.productId) {
    const purchasedProduct = linkedOrder.items.find(
      (item) => Number(item.productId) === Number(payload.productId),
    );
    if (!purchasedProduct) {
      throw {
        status: 400,
        code: "PRODUCT_NOT_IN_ORDER",
        message: "Selected product does not belong to this order",
      };
    }
    linkedProduct = purchasedProduct.product;
  } else if (payload.productId) {
    linkedProduct = await prisma.product.findUnique({
      where: { id: Number(payload.productId) },
      select: { id: true, name: true, sku: true },
    });
    if (!linkedProduct) {
      throw {
        status: 404,
        code: "PRODUCT_NOT_FOUND",
        message: "Product not found",
      };
    }
  }

  const aiSuggestedDepartment =
    options.aiSuggestedDepartment === ROLES.TECHNICAL_STAFF
      ? ROLES.TECHNICAL_STAFF
      : deriveAiSuggestedDepartment(type, {
          orderId: payload.orderId ? Number(payload.orderId) : null,
          productId: payload.productId ? Number(payload.productId) : null,
        });
  const metadata = {
    ...(options.metadata && typeof options.metadata === "object" ? options.metadata : {}),
    currentDepartment: ROLES.CUSTOMER_SERVICE_STAFF,
    targetDepartment: ROLES.CUSTOMER_SERVICE_STAFF,
    aiSuggestedDepartment: aiSuggestedDepartment || null,
  };

  const baseCreateData = {
    type,
    status: "OPEN",
    subject: payload.subject,
    message: payload.message,
    customer: { connect: { id: Number(customerId) } },
    history: { create: { toStatus: "OPEN", changedBy: Number(customerId), note: payload.message } },
    ...(branchId ? { branch: { connect: { id: Number(branchId) } } } : {}),
    ...(payload.orderId ? { order: { connect: { id: Number(payload.orderId) } } } : {}),
    ...(payload.productId ? { product: { connect: { id: Number(payload.productId) } } } : {}),
  };

  let ticket;
  try {
    ticket = await prisma.customerTicket.create({
      data: {
        ...baseCreateData,
        source,
        metadata,
      },
      select: buildCustomerTicketSelectWithAiFields(),
    });
  } catch (error) {
    if (!isMissingCustomerTicketAiColumnError(error)) {
      throw error;
    }

    ticket = await prisma.customerTicket.create({
      data: baseCreateData,
      select: buildCustomerTicketSelect(),
    });
  }

  try {
    const serviceRecipients = await findServiceStaffRecipients(prisma, branchId);
    if (serviceRecipients.length) {
      await prisma.notification.createMany({
        data: serviceRecipients.map((recipient) => ({
          userId: recipient.id,
          title: `Yêu cầu hỗ trợ #${ticket.id}`,
          message: `${ticket.customer?.fullName || ticket.customer?.email || "Khách hàng"} gửi yêu cầu ${ticket.type}: ${ticket.subject}`,
        })),
      });
    }
  } catch (notificationError) {
    console.error("Failed to notify service staff for customer ticket:", notificationError?.message || notificationError);
  }

  return ticket;
}

async function createCustomerTicket(customerId, payload) {
  return createCustomerTicketRecord(customerId, payload, {
    source: CUSTOMER_TICKET_SOURCES.CUSTOMER_FORM,
  });
}

async function createCustomerTicketWithAssistant(customerId, payload) {
  const message = String(payload.message || "").trim();
  if (!message) {
    throw {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Message is required",
    };
  }

  let analysis = null;
  let verification = {
    matchedOrder: null,
    matchedProduct: null,
    aiSuggestedDepartment: null,
  };
  let ticketPayload = {
    type: "GENERAL",
    subject: "Yêu cầu hỗ trợ từ khách hàng",
    message,
  };
  let reply =
    "Tôi đã tạo phiếu hỗ trợ cho bạn. Service sẽ tiếp nhận và phản hồi sớm nhất.";
  let source = CUSTOMER_TICKET_SOURCES.AI_ASSISTANT;
  let metadata = {
    assistantMode: "auto_create",
  };

  try {
    analysis = await analyzeSupportAssistant(customerId, { message });
    if (analysis?.recommendedAction === "RESPOND_ONLY" && !analysis?.shouldCreateTicket) {
      return {
        reply: String(analysis?.reply || "").trim() || "Mình đã trả lời theo thông tin hiện có cho bạn rồi nhé.",
        createdTicket: null,
        suggestedTicket: null,
        analysis: {
          intent: analysis?.intent || "GENERAL",
          confidence: Number.isFinite(Number(analysis?.confidence))
            ? Number(analysis.confidence)
            : 0,
          customerSummary: analysis?.customerSummary || message,
          reason: analysis?.verification?.aiReason || "Assistant chose to respond without creating a ticket",
          mentionedOrderCode: analysis?.mentionedOrderCode || null,
          mentionedProductHints: analysis?.mentionedProductHints || [],
          suggestedSubject: null,
          suggestedMessage: null,
          knowledgeTopic: analysis?.knowledgeTopic || null,
          recommendedAction: analysis?.recommendedAction || "RESPOND_ONLY",
        },
        verification: analysis?.verification || verification,
      };
    }

    const draft = analysis?.suggestedTicket || {};
    verification = {
      matchedOrder: analysis?.verification?.matchedOrder || null,
      matchedProduct: analysis?.verification?.matchedProduct || null,
      aiSuggestedDepartment: analysis?.verification?.aiSuggestedDepartment || null,
    };
    ticketPayload = {
      type: REQUEST_TYPE_VALUES.has(String(draft.type || "").toUpperCase())
        ? String(draft.type).toUpperCase()
        : "GENERAL",
      subject: String(draft.subject || "").trim() || "Yêu cầu hỗ trợ từ khách hàng",
      message: String(draft.message || "").trim() || message,
      ...(draft.orderId ? { orderId: Number(draft.orderId) } : {}),
      ...(draft.productId ? { productId: Number(draft.productId) } : {}),
      ...(draft.branchId ? { branchId: Number(draft.branchId) } : {}),
    };
    reply = String(analysis?.reply || "").trim() || reply;
    metadata = {
      ...metadata,
      analysisSource: analysis?.analysisSource || "rules+db",
      aiConfidence: Number.isFinite(Number(analysis?.confidence))
        ? Math.min(1, Math.max(0, Number(analysis.confidence)))
        : null,
      aiIntent: analysis?.intent || ticketPayload.type,
      aiReason: analysis?.verification?.aiReason || null,
      customerSummary: analysis?.customerSummary || null,
      originalMessage: message,
      matchedOrderId: verification.matchedOrder?.id || null,
      matchedProductId: verification.matchedProduct?.id || null,
    };
  } catch (error) {
    console.error("Assistant ticket creation fallback:", error?.message || error);
    source = CUSTOMER_TICKET_SOURCES.AI_ASSISTANT_FALLBACK;
    metadata = {
      ...metadata,
      fallbackReason: error?.message || "AI analysis failed",
      originalMessage: message,
    };
  }

  const createdTicket = await createCustomerTicketRecord(customerId, ticketPayload, {
    source,
    metadata,
    aiSuggestedDepartment: verification.aiSuggestedDepartment,
  });

  return {
    reply,
    createdTicket,
    suggestedTicket: ticketPayload,
    analysis: {
      intent: analysis?.intent || ticketPayload.type,
      confidence: Number.isFinite(Number(analysis?.confidence))
        ? Number(analysis.confidence)
        : 0,
      customerSummary: analysis?.customerSummary || message,
      reason: analysis?.verification?.aiReason || metadata.fallbackReason || "Fallback to service ticket creation",
      mentionedOrderCode: analysis?.mentionedOrderCode || verification.matchedOrder?.code || null,
      mentionedProductHints: analysis?.mentionedProductHints
        || (verification.matchedProduct?.name
          ? [verification.matchedProduct.name, verification.matchedProduct.sku].filter(Boolean)
          : []),
      suggestedSubject: ticketPayload.subject,
      suggestedMessage: ticketPayload.message,
    },
    verification,
  };
}

async function listCustomerTickets(customerId, query = {}) {
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));
  const [tickets, cases] = await Promise.all([
    prisma.customerTicket.findMany({
      where: { customerId: Number(customerId) },
      include: {
        branch: { select: { id: true, name: true } }, order: { select: { id: true, code: true, deliveredAt: true } }, posOrder: { select: { id: true, createdAt: true, status: true } },
        product: { select: { id: true, name: true, sku: true, thumbnail: true } }, assignedService: { select: { id: true, fullName: true } }, assignedTech: { select: { id: true, fullName: true } },
      },
    }),
    prisma.afterSalesCase.findMany({ where: { customerId: Number(customerId) } }),
  ]);
  const linkedTicketIds = new Set(cases.map((item) => Number(item.ticketId)).filter(Boolean));
  const productIds = [...new Set(cases.map((item) => Number(item.productId)).filter(Boolean))];
  const branchIds = [...new Set(cases.map((item) => Number(item.branchId)).filter(Boolean))];
  const orderIds = [...new Set(cases.map((item) => Number(item.orderId)).filter(Boolean))];
  const posOrderIds = [...new Set(cases.map((item) => Number(item.posOrderId)).filter(Boolean))];
  const [products, branches, orders, posOrders] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, sku: true, thumbnail: true } }),
    prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true } }),
    prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, code: true, deliveredAt: true } }),
    prisma.posOrder.findMany({ where: { id: { in: posOrderIds } }, select: { id: true, createdAt: true, status: true } }),
  ]);
  const productMap = new Map(products.map((item) => [item.id, item]));
  const branchMap = new Map(branches.map((item) => [item.id, item]));
  const orderMap = new Map(orders.map((item) => [item.id, item]));
  const posOrderMap = new Map(posOrders.map((item) => [item.id, item]));
  const isTechTicket = (ticket) => Boolean(
    ticket.assignedTechId
    || ["ESCALATED_TO_TECH", "TECH_REVIEWING"].includes(ticket.status)
    || ticket.metadata?.currentDepartment === ROLES.TECHNICAL_STAFF
    || ticket.metadata?.targetDepartment === ROLES.TECHNICAL_STAFF
  );
  let items = [
    ...tickets.filter((ticket) => !linkedTicketIds.has(ticket.id)).map((ticket) => ({
      ...ticket, reference: `ticket-${ticket.id}`, code: `TKT-${String(ticket.id).padStart(6, "0")}`, recordSource: "CUSTOMER_TICKET",
      tab: isTechTicket(ticket) ? "warranty" : "support", requestedAt: ticket.createdAt,
      posOrder: ticket.posOrder ? { ...ticket.posOrder, code: `POS-${ticket.posOrder.id}`, completedAt: ticket.posOrder.createdAt } : null,
    })),
    ...cases.map((item) => ({
      ...item, reference: `after-sales-${item.id}`, recordSource: "AFTER_SALES_CASE", tab: "warranty", subject: item.reason,
      message: item.reason, createdAt: item.requestedAt, resolvedAt: item.completedAt, product: productMap.get(item.productId) || null, branch: branchMap.get(item.branchId) || null,
      order: orderMap.get(item.orderId) || null,
      posOrder: posOrderMap.has(item.posOrderId) ? { ...posOrderMap.get(item.posOrderId), code: `POS-${item.posOrderId}`, completedAt: posOrderMap.get(item.posOrderId).createdAt } : null,
    })),
  ];
  if (query.tab) items = items.filter((item) => item.tab === query.tab);
  if (query.status) items = items.filter((item) => item.status === query.status || item.warrantyStatus === query.status);
  const search = String(query.search || "").trim().toLocaleLowerCase("vi");
  if (search) items = items.filter((item) => [item.code, item.subject, item.message, item.product?.name, item.product?.sku].some((value) => String(value || "").toLocaleLowerCase("vi").includes(search)));
  items.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  const counts = {
    support: tickets.filter((ticket) => !linkedTicketIds.has(ticket.id) && !isTechTicket(ticket)).length,
    warranty: cases.length + tickets.filter((ticket) => !linkedTicketIds.has(ticket.id) && isTechTicket(ticket)).length,
  };
  const total = items.length;
  return { items: items.slice((page - 1) * limit, page * limit), pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }, counts };
}

async function getCustomerTicketDetail(customerId, reference) {
  const value = String(reference || "");
  const match = value.match(/^(ticket|after-sales)-(\d+)$/);
  if (!match) throw { status: 404, code: "TICKET_NOT_FOUND", message: "Customer ticket not found" };
  const id = Number(match[2]);
  if (match[1] === "ticket") {
    const ticket = await prisma.customerTicket.findFirst({
      where: { id, customerId: Number(customerId) },
      include: {
        branch: { select: { id: true, name: true } }, order: { select: { id: true, code: true, deliveredAt: true } }, posOrder: { select: { id: true, createdAt: true, status: true } },
        product: { select: { id: true, name: true, sku: true, thumbnail: true } }, assignedService: { select: { id: true, fullName: true } }, assignedTech: { select: { id: true, fullName: true } },
        history: { orderBy: { createdAt: "asc" }, include: { actor: { select: { id: true, fullName: true } } } },
      },
    });
    if (!ticket) throw { status: 404, code: "TICKET_NOT_FOUND", message: "Customer ticket not found" };
    const attachments = await listCustomerTicketAttachments(customerId, id);
    return { ...ticket, reference: value, code: `TKT-${String(id).padStart(6, "0")}`, recordSource: "CUSTOMER_TICKET", posOrder: ticket.posOrder ? { ...ticket.posOrder, code: `POS-${ticket.posOrder.id}`, completedAt: ticket.posOrder.createdAt } : null, timeline: ticket.history, attachments };
  }
  const item = await prisma.afterSalesCase.findFirst({ where: { id, customerId: Number(customerId) }, include: { history: { orderBy: { createdAt: "asc" } }, evidence: { orderBy: { createdAt: "desc" } }, faultyProduct: true } });
  if (!item) throw { status: 404, code: "TICKET_NOT_FOUND", message: "Customer ticket not found" };
  const [product, branch, order, posOrder, staff] = await Promise.all([
    prisma.product.findUnique({ where: { id: item.productId }, select: { id: true, name: true, sku: true, thumbnail: true } }),
    prisma.branch.findUnique({ where: { id: item.branchId }, select: { id: true, name: true } }),
    item.orderId ? prisma.order.findUnique({ where: { id: item.orderId }, select: { id: true, code: true, deliveredAt: true } }) : null,
    item.posOrderId ? prisma.posOrder.findUnique({ where: { id: item.posOrderId }, select: { id: true, createdAt: true, status: true } }) : null,
    prisma.user.findMany({ where: { id: { in: [item.assignedServiceId, item.assignedTechId].filter(Boolean) } }, select: { id: true, fullName: true } }),
  ]);
  const staffMap = new Map(staff.map((user) => [user.id, user]));
  return { ...item, reference: value, recordSource: "AFTER_SALES_CASE", subject: item.reason, message: item.reason, createdAt: item.requestedAt, resolvedAt: item.completedAt, product, branch, order, posOrder: posOrder ? { ...posOrder, code: `POS-${posOrder.id}`, completedAt: posOrder.createdAt } : null, assignedService: staffMap.get(item.assignedServiceId) || null, assignedTech: staffMap.get(item.assignedTechId) || null, timeline: item.history };
}

async function findScopedCustomerTicket(customerId, ticketId, db = prisma) {
  const ticket = await db.customerTicket.findFirst({
    where: {
      id: Number(ticketId),
      customerId: Number(customerId),
    },
    select: {
      id: true,
      customerId: true,
      branchId: true,
      orderId: true,
      productId: true,
      type: true,
      status: true,
      subject: true,
    },
  });

  if (!ticket) {
    throw {
      status: 404,
      code: "TICKET_NOT_FOUND",
      message: "Customer ticket not found",
    };
  }

  return ticket;
}

async function listCustomerTicketAttachments(customerId, ticketId) {
  const ticket = await findScopedCustomerTicket(customerId, ticketId);
  return prisma.mediaAsset.findMany({
    where: {
      sourceRefs: {
        path: ["ticketId"],
        equals: Number(ticket.id),
      },
    },
    select: {
      id: true,
      fileName: true,
      mediaType: true,
      mimeType: true,
      sizeBytes: true,
      cloudinaryUrl: true,
      publicPath: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
}

async function uploadCustomerTicketAttachments(customerId, ticketId, files = []) {
  const ticket = await findScopedCustomerTicket(customerId, ticketId);
  const normalizedFiles = Array.isArray(files) ? files.slice(0, 5) : [];

  if (!normalizedFiles.length) {
    throw {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "At least one attachment is required",
    };
  }

  const uploadedAssets = [];
  for (const file of normalizedFiles) {
    const isVideo = file.mimetype?.startsWith("video/");
    const cloudinaryUrl = isVideo
      ? await uploadVideo(file.buffer, "roborock/customer-ticket-attachments")
      : await uploadImage(file.buffer, "roborock/customer-ticket-attachments");

    const created = await prisma.mediaAsset.create({
      data: {
        publicPath: cloudinaryUrl,
        localPath: null,
        fileName: file.originalname,
        mediaType: isVideo ? "VIDEO" : "IMAGE",
        mimeType: file.mimetype,
        sizeBytes: file.size,
        cloudinaryUrl,
        sourceRefs: {
          ticketId: Number(ticket.id),
          customerId: Number(customerId),
          branchId: ticket.branchId ? Number(ticket.branchId) : null,
          orderId: ticket.orderId ? Number(ticket.orderId) : null,
          productId: ticket.productId ? Number(ticket.productId) : null,
          ticketType: ticket.type,
        },
      },
      select: {
        id: true,
        fileName: true,
        mediaType: true,
        mimeType: true,
        sizeBytes: true,
        cloudinaryUrl: true,
        publicPath: true,
        createdAt: true,
      },
    });

    uploadedAssets.push(created);
  }

  return uploadedAssets;
}

async function listOnlineOrders(customerId, query = {}) {
  const page = Number(query.page || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));

  const where = {
    customerId: Number(customerId),
  };

  const statusFilters = {
    processing: ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING"],
    shipping: ["READY_TO_SHIP", "SHIPPING"],
    completed: ["DELIVERED"],
    cancelled: ["CANCELLED"],
  };
  const requestedStatus = String(query.status || "").trim();

  if (requestedStatus && requestedStatus.toLowerCase() !== "all") {
    const mappedStatuses = statusFilters[requestedStatus.toLowerCase()];
    where.status = mappedStatuses ? { in: mappedStatuses } : requestedStatus;
  }

  const search = String(query.search || "").trim();
  if (search) {
    where.OR = [
      { code: { contains: search, mode: "insensitive" } },
      { shippingAddress: { contains: search, mode: "insensitive" } },
      { note: { contains: search, mode: "insensitive" } },
    ];
  }

  const dateFrom = parseOptionalDate(query.dateFrom);
  const dateTo = parseOptionalDate(query.dateTo, { endOfDay: true });
  if (dateFrom || dateTo) {
    where.createdAt = {
      ...(dateFrom ? { gte: dateFrom } : {}),
      ...(dateTo ? { lte: dateTo } : {}),
    };
  }

  const [items, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        code: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingAddress: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                thumbnail: true,
                images: {
                  where: { deletedAt: null },
                  orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                  take: 1,
                  select: { imageUrl: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.order.count({ where }),
  ]);

  return {
    items: items.map((order) => ({
      ...order,
      totalAmount: toNumber(order.totalAmount),
      shippingFee: toNumber(order.shippingFee),
      items: order.items.map((item) => ({
        ...item,
        price: toNumber(item.price),
      })),
    })),
    total,
  };
}

export {
  listCategories,
  listBranches,
  createOnlineOrder,
  getOnlineOrder,
  listNotifications,
  markNotificationRead,
  updateNotificationStatus,
  markAllNotificationsRead,
  analyzeSupportAssistant,
  createCustomerTicket,
  createCustomerTicketWithAssistant,
  listCustomerTickets,
  getCustomerTicketDetail,
  findScopedCustomerTicket,
  listCustomerTicketAttachments,
  uploadCustomerTicketAttachments,
  getCategoryBySlug,
  listProducts,
  getProductBySlug,
  listBanners,
  listVideos,
  listPageSections,
  getPageSection,
  listOnlineOrders,
};
