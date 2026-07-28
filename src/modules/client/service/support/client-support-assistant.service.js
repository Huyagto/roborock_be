import prisma from "@/config/prisma.js";
import { analyzeSupportMessageWithOpenAI } from "@/shared/services/openai.service.js";
import { toNumber } from "@/modules/client/service/client-service.helpers.js";
import { ROLES } from "@/shared/constants/roles.js";
import { TECHNICAL_ELIGIBLE_STATUSES } from "../ticket/client-ticket.constants.js";
import {
  buildAssistantReply,
  buildKnowledgeAssistantReply,
  buildRuleBasedFollowUpQuestion,
  buildAssistantSubject,
  chooseBestOrderMatch,
  deriveAiSuggestedDepartment,
  detectAssistantKnowledgeTopic,
  detectRuleBasedMissingFields,
  inferSupportIntent,
  normalizeAssistantIntent,
  sanitizeAssistantCustomerSummary,
  shouldAutoCreateTicket,
  shouldUseOpenAIForSupport,
} from "./client-support-rules.js";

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

export { analyzeSupportAssistant, deriveAiSuggestedDepartment };
