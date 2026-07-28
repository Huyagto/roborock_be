import {
  CUSTOMER_TICKET_SOURCES,
  REQUEST_TYPE_VALUES,
} from "./client-ticket.constants.js";
import { analyzeSupportAssistant } from "../support/client-support-assistant.service.js";
import { createCustomerTicketRecord } from "./client-ticket-create.service.js";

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

export { createCustomerTicketWithAssistant };
