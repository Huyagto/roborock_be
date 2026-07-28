import crypto from "node:crypto";
import prisma from "@/config/prisma.js";
import env from "@/config/env.js";
import { getOpenAIClient } from "@/shared/services/openai.service.js";
import * as afterSalesService from "@/modules/after-sales/service/after-sales.service.js";
import { listDeviceUnits } from "@/shared/domain/device-code.js";

import { CHAT_INTENTS, detectChatIntent } from "../domain/chat.intent.js";
import { buildChatSystemPrompt } from "../domain/chat.prompt.js";
import * as tools from "../domain/chat.tools.js";

const MAX_TOOL_ROUNDS = 6;
const PENDING_TICKET_METADATA_KEY = "pendingTicketConfirmation";
const TICKET_CONFIRM_VALUES = new Set([
  "xac nhan tao ticket",
  "xac nhan tao yeu cau",
  "xac nhan",
  "dong y",
  "dong y tao",
  "tao ticket",
  "tao ho tro",
  "tao yeu cau",
  "ok tao ticket",
  "ok",
]);
const TICKET_CANCEL_VALUES = new Set([
  "chua toi muon bo sung",
  "toi muon bo sung",
  "bo sung thong tin",
  "chua",
  "khong",
  "huy",
  "huy tao ticket",
  "de toi bo sung",
]);

function createEmptyToolState() {
  return {
    knowledgeResults: [],
    products: [],
    productComparison: [],
    productDetails: [],
    recentOrders: [],
    matchedOrders: [],
    createdTickets: [],
    policyArticles: [],
  };
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function createAction(id, label, value = label) {
  return { id, label, value };
}

function mapStoredMessage(message) {
  return {
    id: message.publicId,
    role: String(message.role || "").toLowerCase(),
    content: message.content,
    intent: message.intent || null,
    actions: Array.isArray(message.actions) ? message.actions : [],
    sources: Array.isArray(message.sources) ? message.sources : [],
    metadata: message.metadata || null,
    createdAt: message.createdAt,
  };
}

function getSessionMetadata(session) {
  return session?.metadata && typeof session.metadata === "object" && !Array.isArray(session.metadata)
    ? { ...session.metadata }
    : {};
}

function getPendingTicketConfirmation(session) {
  const metadata = getSessionMetadata(session);
  const pending = metadata[PENDING_TICKET_METADATA_KEY];

  if (!pending || typeof pending !== "object" || Array.isArray(pending)) {
    return null;
  }

  if (!pending.toolName || !pending.args) {
    return null;
  }

  return pending;
}

function isTicketConfirmationMessage(message) {
  const normalized = normalizeText(message);
  if (TICKET_CONFIRM_VALUES.has(normalized)) {
    return true;
  }

  return (
    normalized.includes("xac nhan") ||
    normalized.includes("dong y tao") ||
    normalized.includes("tao giup") ||
    normalized.includes("gui di")
  );
}

function isTicketCancellationMessage(message) {
  const normalized = normalizeText(message);
  if (TICKET_CANCEL_VALUES.has(normalized)) {
    return true;
  }

  return (
    normalized.includes("bo sung") ||
    normalized.includes("chua tao") ||
    normalized.includes("khong tao") ||
    normalized.includes("huy tao")
  );
}

function deriveSessionTitle(message) {
  const normalized = String(message || "").replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  return normalized.length > 80 ? `${normalized.slice(0, 77).trim()}...` : normalized;
}

function createSource(source) {
  if (!source) return null;

  if (source.articleTitle) {
    return {
      id: `kb-${source.id}`,
      title: source.articleTitle,
      category: source.category,
      url: source.sourceUrl || null,
    };
  }

  return {
    id: String(source.id || `src-${Date.now()}-${Math.round(Math.random() * 1000)}`),
    title: String(source.title || "").trim(),
    category: String(source.category || "FAQ").trim(),
    url: source.url || null,
  };
}

function buildTicketConfirmationDraft(pendingConfirmation) {
  const ticketType =
    pendingConfirmation.toolName === "createServiceTicket" ? "yêu cầu bảo hành/sửa lỗi" : "ticket hỗ trợ";
  const subject = String(pendingConfirmation.args?.subject || "").trim();
  const details = String(pendingConfirmation.args?.message || "").trim();
  const lines = [
    `Mình đã chuẩn bị ${ticketType} với nội dung sau:`,
    subject ? `Tiêu đề: ${subject}` : null,
    details ? `Mô tả: ${details}` : null,
    "Bạn xác nhận để mình tạo ticket nhé?",
  ].filter(Boolean);

  return {
    answer: lines.join("\n"),
    actions: [
      createAction("ticket-confirm", "Xác nhận tạo ticket", "Xác nhận tạo ticket"),
      createAction("ticket-cancel", "Chưa, tôi muốn bổ sung", "Chưa, tôi muốn bổ sung"),
    ],
    sources: [],
    escalate: false,
  };
}

function buildTicketCreatedDraft(ticket, pendingConfirmation) {
  const ticketCode = ticket?.code || ticket?.ticketCode || ticket?.publicId || ticket?.id;
  const ticketType =
    pendingConfirmation?.toolName === "createServiceTicket" ? "yêu cầu bảo hành" : "ticket hỗ trợ";

  return {
    answer: ticketCode
      ? `Mình đã tạo ${ticketType} thành công. Mã ticket của bạn là ${ticketCode}.`
      : `Mình đã tạo ${ticketType} thành công. Đội hỗ trợ sẽ tiếp nhận và phản hồi sớm cho bạn.`,
    actions: [],
    sources: [],
    escalate: false,
  };
}

function buildTicketCancelledDraft() {
  return {
    answer:
      "Mình chưa tạo ticket nhé. Bạn cứ nhắn thêm mã đơn, tên sản phẩm, thời gian mua hoặc mô tả lỗi để mình cập nhật lại trước khi gửi.",
    actions: [],
    sources: [],
    escalate: false,
  };
}

async function updateSessionPendingConfirmation(sessionId, pendingConfirmation) {
  const session = await prisma.chatSession.findUnique({
    where: { id: Number(sessionId) },
    select: { metadata: true },
  });
  const metadata = getSessionMetadata(session);

  if (pendingConfirmation) {
    metadata[PENDING_TICKET_METADATA_KEY] = pendingConfirmation;
  } else {
    delete metadata[PENDING_TICKET_METADATA_KEY];
  }

  return prisma.chatSession.update({
    where: { id: Number(sessionId) },
    data: {
      metadata: Object.keys(metadata).length ? metadata : null,
    },
  });
}

function buildFallbackActions(intent, toolContext = {}) {
  if (intent === CHAT_INTENTS.ORDER_SUPPORT) {
    return [
      createAction("order-code", "Kiểm tra đơn hàng", "Tôi muốn kiểm tra đơn hàng"),
      createAction("shipping-policy", "Phí vận chuyển", "Cho tôi biết chính sách giao hàng"),
    ];
  }

  if (intent === CHAT_INTENTS.PRODUCT_COMPARISON || intent === CHAT_INTENTS.PRODUCT_ADVICE) {
    const products = Array.isArray(toolContext.products) ? toolContext.products.slice(0, 3) : [];
    if (products.length >= 2) {
      return products.map((product) =>
        createAction(`product-${product.id}`, product.name, `Cho tôi biết thêm về ${product.name}`),
      );
    }

    return [
      createAction("advise-home", "Tư vấn cho nhà nhỏ", "Tư vấn robot cho căn hộ nhỏ"),
      createAction("advise-pets", "Tư vấn cho nhà có thú cưng", "Tư vấn robot cho nhà có thú cưng"),
    ];
  }

  if (intent === CHAT_INTENTS.WARRANTY_SUPPORT || intent === CHAT_INTENTS.SERVICE_SUPPORT) {
    return [
      createAction("service-order", "Tôi nhớ mã đơn", "Tôi nhớ mã đơn hàng"),
      createAction("service-product", "Tôi nhớ tên sản phẩm", "Tôi nhớ tên sản phẩm"),
      createAction("service-ticket", "Tạo ticket hỗ trợ", "Tôi muốn tạo ticket hỗ trợ"),
    ];
  }

  return [
    createAction("site-help", "Hướng dẫn mua hàng", "Hướng dẫn mua hàng trên website"),
    createAction("policy-help", "Chính sách bảo hành", "Giải thích chính sách bảo hành"),
    createAction("product-help", "Tư vấn sản phẩm", "Tư vấn sản phẩm phù hợp cho tôi"),
  ];
}

function buildFallbackAnswer({ intent, message, toolContext, authenticated }) {
  const topKnowledge = Array.isArray(toolContext.knowledgeResults) ? toolContext.knowledgeResults[0] : null;

  if (intent === CHAT_INTENTS.ORDER_SUPPORT && !authenticated) {
    return {
      answer:
        "Mình có thể hỗ trợ kiểm tra đơn hàng, nhưng để xem dữ liệu đơn thật bạn cần đăng nhập hoặc gửi mã đơn hàng chính xác để mình tra cứu tiếp.",
      actions: buildFallbackActions(intent, toolContext),
      sources: topKnowledge ? [createSource(topKnowledge)] : [],
      escalate: false,
    };
  }

  if (Array.isArray(toolContext.productComparison) && toolContext.productComparison.length >= 2) {
    const names = toolContext.productComparison.map((item) => item.name).join(" và ");
    return {
      answer: `Mình đã tìm thấy ${names}. Nếu bạn muốn, mình có thể tiếp tục so sánh về giá, tính năng nổi bật, độ phù hợp với diện tích nhà hoặc nhu cầu nuôi thú cưng.`,
      actions: [
        createAction("compare-price", "So sánh giá", `So sánh giá của ${names}`),
        createAction("compare-features", "So sánh tính năng", `So sánh tính năng của ${names}`),
      ],
      sources: topKnowledge ? [createSource(topKnowledge)] : [],
      escalate: false,
    };
  }

  if (Array.isArray(toolContext.products) && toolContext.products.length) {
    const product = toolContext.products[0];
    return {
      answer: `Mình đã tìm thấy ${product.name}. ${
        product.shortDescription ||
        "Nếu bạn muốn, mình có thể giải thích thêm về tính năng, giá hiện tại và độ phù hợp với nhu cầu của bạn."
      }`,
      actions: buildFallbackActions(intent, toolContext),
      sources: topKnowledge ? [createSource(topKnowledge)] : [],
      escalate: false,
    };
  }

  if (topKnowledge?.content) {
    return {
      answer: `${topKnowledge.content.slice(0, 420)}${topKnowledge.content.length > 420 ? "..." : ""}`,
      actions: buildFallbackActions(intent, toolContext),
      sources: [createSource(topKnowledge)],
      escalate: false,
    };
  }

  return {
    answer: `Mình đã ghi nhận câu hỏi "${message}". Hiện mình chưa có đủ dữ liệu chắc chắn để trả lời chi tiết hơn, nên bạn có thể nói rõ thêm mã đơn, tên sản phẩm, model hoặc nhu cầu cụ thể để mình hỗ trợ đúng hơn.`,
    actions: buildFallbackActions(intent, toolContext),
    sources: [],
    escalate: false,
  };
}

function getStructuredResponseSchema() {
  return {
    type: "json_schema",
    name: "roborock_chat_response",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["answer", "actions", "sources", "escalate"],
      properties: {
        answer: { type: "string" },
        actions: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "label", "value"],
            properties: {
              id: { type: "string" },
              label: { type: "string" },
              value: { type: "string" },
            },
          },
        },
        sources: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "title", "category", "url"],
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              category: { type: "string" },
              url: { type: ["string", "null"] },
            },
          },
        },
        escalate: { type: "boolean" },
      },
    },
  };
}

function getToolDefinitions() {
  return [
    {
      type: "function",
      name: "searchKnowledgeBase",
      description: "Tìm nội dung knowledge base tĩnh hoặc bán tĩnh liên quan đến câu hỏi hiện tại.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string" },
          categories: {
            type: "array",
            items: { type: "string" },
          },
        },
      },
    },
    {
      type: "function",
      name: "getPolicyArticle",
      description: "Lấy một bài chính sách phù hợp theo category hoặc từ khóa.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["category"],
        properties: {
          category: { type: "string" },
          search: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "searchProducts",
      description: "Tìm sản phẩm phù hợp theo query. Dùng khi người dùng muốn tư vấn model hoặc đang mô tả nhu cầu.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "getProductDetail",
      description: "Lấy chi tiết một sản phẩm theo id, slug hoặc sku.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["identifier"],
        properties: {
          identifier: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "compareProducts",
      description: "So sánh tối đa 3 sản phẩm theo id, slug hoặc sku.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["identifiers"],
        properties: {
          identifiers: {
            type: "array",
            items: { type: "string" },
            minItems: 2,
            maxItems: 3,
          },
        },
      },
    },
    {
      type: "function",
      name: "getRecentOrders",
      description: "Lấy danh sách đơn hàng gần đây của người dùng đã đăng nhập.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
    },
    {
      type: "function",
      name: "findOrderByCode",
      description: "Tìm đơn hàng theo mã đơn. Chỉ dùng cho người dùng đã đăng nhập hoặc khi đã có quyền xem đơn tương ứng.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["code"],
        properties: {
          code: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "createSupportTicket",
      description: "Tạo ticket hỗ trợ đơn hàng hoặc chăm sóc khách hàng khi người dùng đã yêu cầu rõ ràng.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["subject", "message", "confirmedByUser"],
        properties: {
          subject: { type: "string" },
          message: { type: "string" },
          orderId: { type: "number" },
          productId: { type: "number" },
          confirmedByUser: { type: "boolean" },
        },
      },
    },
    {
      type: "function",
      name: "createServiceTicket",
      description: "Tạo ticket bảo hành hoặc lỗi máy khi người dùng đã yêu cầu rõ ràng.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["subject", "message", "confirmedByUser"],
        properties: {
          subject: { type: "string" },
          message: { type: "string" },
          orderId: { type: "number" },
          productId: { type: "number" },
          type: { type: "string" },
          confirmedByUser: { type: "boolean" },
        },
      },
    },
  ];
}

function parseJsonArguments(argumentsText) {
  try {
    return argumentsText ? JSON.parse(argumentsText) : {};
  } catch {
    return {};
  }
}

function extractSourcesFromToolResult(name, result) {
  if (!result?.ok) return [];

  if (name === "searchKnowledgeBase") {
    return (Array.isArray(result.data) ? result.data : []).map((item) => createSource(item)).filter(Boolean);
  }

  if (name === "getPolicyArticle" && result.data) {
    return [
      createSource({
        id: `policy-${result.data.id}`,
        title: result.data.title,
        category: result.data.category,
        url: result.data.sourceUrl || null,
      }),
    ].filter(Boolean);
  }

  return [];
}

function buildToolSummary(toolState) {
  return {
    knowledgeResults: toolState.knowledgeResults,
    products: toolState.products,
    productComparison: toolState.productComparison,
    productDetails: toolState.productDetails,
    recentOrders: toolState.recentOrders,
    matchedOrders: toolState.matchedOrders,
    createdTickets: toolState.createdTickets,
    policyArticles: toolState.policyArticles,
  };
}

function buildTicketConfirmationResult(name, args) {
  return {
    ok: false,
    requiresConfirmation: true,
    confirmation: {
      toolName: name,
      args: {
        subject: args.subject,
        message: args.message,
        orderId: args.orderId,
        productId: args.productId,
        ...(name === "createServiceTicket" ? { type: args.type || "PRODUCT_FAULT" } : {}),
      },
    },
  };
}

async function executeToolCall(toolCall, context) {
  const name = String(toolCall?.name || "");
  const args = parseJsonArguments(toolCall?.arguments);
  const { user, toolState, currentMessage } = context;

  try {
    switch (name) {
      case "searchKnowledgeBase": {
        const data = await tools.searchKnowledgeBase(args.query, { categories: args.categories });
        toolState.knowledgeResults = Array.isArray(data) ? data : [];
        return { ok: true, data: toolState.knowledgeResults };
      }
      case "getPolicyArticle": {
        const data = await tools.getPolicyArticle(args.category, args.search || currentMessage);
        toolState.policyArticles = data ? [data] : [];
        return { ok: true, data };
      }
      case "searchProducts": {
        const data = await tools.searchProducts(args.query);
        toolState.products = Array.isArray(data) ? data : [];
        return { ok: true, data: toolState.products };
      }
      case "getProductDetail": {
        const data = await tools.getProductDetail(args.identifier);
        toolState.productDetails = data ? [data] : [];
        return { ok: true, data };
      }
      case "compareProducts": {
        const data = await tools.compareProducts(args.identifiers);
        toolState.productComparison = Array.isArray(data) ? data : [];
        return { ok: true, data: toolState.productComparison };
      }
      case "getRecentOrders": {
        if (!user?.id) {
          return { ok: false, error: "Người dùng chưa đăng nhập nên chưa thể xem đơn hàng gần đây." };
        }
        const data = await tools.getRecentOrders(user.id);
        toolState.recentOrders = Array.isArray(data) ? data : [];
        return { ok: true, data: toolState.recentOrders };
      }
      case "findOrderByCode": {
        if (!user?.id) {
          return { ok: false, error: "Người dùng chưa đăng nhập nên chưa thể tra cứu đơn theo mã." };
        }
        const data = await tools.findOrderByCode(user.id, args.code);
        toolState.matchedOrders = data ? [data] : [];
        return { ok: true, data };
      }
      case "createSupportTicket": {
        if (!user?.id) {
          return { ok: false, error: "Người dùng chưa đăng nhập nên chưa thể tạo ticket hỗ trợ." };
        }
        if (!args.confirmedByUser) {
          return buildTicketConfirmationResult(name, args);
        }
        const data = await tools.createSupportTicket({
          customerId: user.id,
          subject: args.subject,
          message: args.message,
          orderId: args.orderId,
          productId: args.productId,
          metadata: { source: "tool-orchestration" },
        });
        toolState.createdTickets.push(data);
        return { ok: true, data };
      }
      case "createServiceTicket": {
        if (!user?.id) {
          return { ok: false, error: "Người dùng chưa đăng nhập nên chưa thể tạo ticket service." };
        }
        if (!args.confirmedByUser) {
          return buildTicketConfirmationResult(name, args);
        }
        const data = await tools.createServiceTicket({
          customerId: user.id,
          subject: args.subject,
          message: args.message,
          orderId: args.orderId,
          productId: args.productId,
          type: args.type || "PRODUCT_FAULT",
          metadata: { source: "tool-orchestration" },
        });
        toolState.createdTickets.push(data);
        return { ok: true, data };
      }
      default:
        return { ok: false, error: `Tool ${name} is not supported.` };
    }
  } catch (error) {
    return {
      ok: false,
      error: error?.message || `Tool ${name} failed.`,
    };
  }
}

function parseStructuredAssistantOutput(response, fallback) {
  try {
    const parsed = JSON.parse(response.output_text);
    return {
      answer: String(parsed?.answer || "").trim(),
      actions: Array.isArray(parsed?.actions) ? parsed.actions.slice(0, 4) : [],
      sources: Array.isArray(parsed?.sources)
        ? parsed.sources.map((source) => createSource(source)).filter(Boolean).slice(0, 6)
        : [],
      escalate: Boolean(parsed?.escalate),
    };
  } catch {
    return fallback;
  }
}

function collectFunctionCalls(response) {
  return Array.isArray(response?.output)
    ? response.output.filter((item) => item?.type === "function_call")
    : [];
}

async function orchestrateAssistantReply({ message, intent, authenticated, recentMessages, user }) {
  const openai = getOpenAIClient();
  const toolState = createEmptyToolState();
  const shouldStoreResponses = true;

  if (intent === CHAT_INTENTS.PRODUCT_ADVICE) {
    toolState.products = await tools.searchProducts(message);
  }

  if (!openai) {
    return {
      draft: buildFallbackAnswer({
        intent,
        message,
        toolContext: buildToolSummary(toolState),
        authenticated,
      }),
      toolState,
      executedTools: [],
      pendingConfirmation: null,
    };
  }

  const instructions = buildChatSystemPrompt({
    intent,
    authenticated,
    recentMessages,
    recommendedProducts: toolState.products,
  });
  const toolsDefinition = getToolDefinitions();
  const executedTools = [];

  let response = await openai.responses.create({
    model: env.CHAT_ASSISTANT_OPENAI_MODEL,
    temperature: 0.2,
    // Tool-calling rounds depend on previous_response_id, so the response chain must be stored.
    store: shouldStoreResponses,
    instructions,
    input: String(message || ""),
    tools: toolsDefinition,
    parallel_tool_calls: false,
    max_tool_calls: 8,
    text: { format: getStructuredResponseSchema() },
  });

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const functionCalls = collectFunctionCalls(response);
    if (!functionCalls.length) break;

    const outputs = [];

    for (const toolCall of functionCalls) {
      const result = await executeToolCall(toolCall, { user, toolState, currentMessage: message });
      executedTools.push({
        callId: toolCall.call_id,
        name: toolCall.name,
        arguments: parseJsonArguments(toolCall.arguments),
        result,
      });
      outputs.push({
        type: "function_call_output",
        call_id: toolCall.call_id,
        output: JSON.stringify(result),
      });
    }

    response = await openai.responses.create({
      model: env.CHAT_ASSISTANT_OPENAI_MODEL,
      temperature: 0.2,
      store: shouldStoreResponses,
      instructions,
      previous_response_id: response.id,
      input: outputs,
      tools: toolsDefinition,
      parallel_tool_calls: false,
      max_tool_calls: 8,
      text: { format: getStructuredResponseSchema() },
    });
  }

  const pendingConfirmationTool = executedTools.find((toolCall) => toolCall?.result?.requiresConfirmation);
  if (pendingConfirmationTool?.result?.confirmation) {
    return {
      draft: buildTicketConfirmationDraft(pendingConfirmationTool.result.confirmation),
      toolState,
      executedTools,
      pendingConfirmation: pendingConfirmationTool.result.confirmation,
    };
  }

  const fallback = buildFallbackAnswer({
    intent,
    message,
    toolContext: buildToolSummary(toolState),
    authenticated,
  });
  const draft = parseStructuredAssistantOutput(response, fallback);

  if (!draft.sources.length) {
    const sourceMap = new Map();
    for (const toolCall of executedTools) {
      for (const source of extractSourcesFromToolResult(toolCall.name, toolCall.result)) {
        if (!sourceMap.has(source.id)) {
          sourceMap.set(source.id, source);
        }
      }
    }
    draft.sources = [...sourceMap.values()].slice(0, 6);
  }

  return { draft, toolState, executedTools, pendingConfirmation: null };
}

async function createSession(user, payload = {}) {
  const anonymousAccessToken = user?.id ? null : crypto.randomBytes(32).toString("base64url");
  const session = await prisma.chatSession.create({
    data: {
      customerId: user?.id ? Number(user.id) : null,
      title: payload.title ? String(payload.title).trim().slice(0, 200) : null,
      locale: payload.locale ? String(payload.locale).trim().slice(0, 20) : "vi-VN",
      metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : null,
      conversationType: payload.conversationType || "GENERAL",
      flowStep: payload.conversationType === "COMPLAINT" ? "CATEGORY" : payload.conversationType === "WARRANTY" ? "ORDER" : null,
      flowState: payload.conversationType && payload.conversationType !== "GENERAL" ? {} : null,
      anonymousTokenHash: anonymousAccessToken ? hashSessionAccessToken(anonymousAccessToken) : null,
    },
  });

  return {
    id: session.publicId,
    title: session.title,
    status: session.status,
    locale: session.locale,
    metadata: session.metadata,
    createdAt: session.createdAt,
    sessionAccessToken: anonymousAccessToken,
  };
}

async function resolveSessionByPublicId(publicId) {
  const session = await prisma.chatSession.findUnique({
    where: { publicId: String(publicId || "") },
  });

  if (!session) {
    throw { status: 404, message: "Chat session not found" };
  }

  return session;
}

function hashSessionAccessToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function sessionTokenMatches(session, token) {
  if (!session.anonymousTokenHash || !token) return false;
  const expected = Buffer.from(session.anonymousTokenHash, "hex");
  const actual = Buffer.from(hashSessionAccessToken(token), "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

async function authorizeSessionAccess(session, user, sessionAccessToken) {
  if (!session) {
    throw { status: 404, message: "Chat session not found" };
  }

  if (!session.customerId) {
    if (!sessionTokenMatches(session, sessionAccessToken)) {
      throw { status: 403, code: "CHAT_SESSION_TOKEN_INVALID", message: "Chat session access token is invalid" };
    }
    if (user?.id) {
      const claimed = await prisma.chatSession.updateMany({
        where: { id: session.id, customerId: null, anonymousTokenHash: session.anonymousTokenHash },
        data: { customerId: Number(user.id), anonymousTokenHash: null },
      });
      if (claimed.count !== 1) throw { status: 409, code: "CHAT_SESSION_ALREADY_CLAIMED", message: "Chat session was already claimed" };
      return { ...session, customerId: Number(user.id), anonymousTokenHash: null };
    }
    return session;
  }

  if (!user?.id || Number(user.id) !== Number(session.customerId)) {
    throw { status: 403, message: "You do not have access to this chat session" };
  }
  return session;
}

async function listSessionMessages(user, sessionPublicId, sessionAccessToken) {
  const resolved = await resolveSessionByPublicId(sessionPublicId);
  const session = await authorizeSessionAccess(resolved, user, sessionAccessToken);
  const messages = await prisma.chatMessage.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: "asc" },
  });

  return {
    session: {
      id: session.publicId,
      title: session.title,
      status: session.status,
      locale: session.locale,
      metadata: session.metadata,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    },
    messages: messages.map(mapStoredMessage),
  };
}

async function createAssistantMessage(sessionId, { intent, answer, actions, sources, toolCalls }) {
  const saved = await prisma.chatMessage.create({
    data: {
      sessionId: Number(sessionId),
      role: "ASSISTANT",
      content: answer,
      intent,
      actions,
      sources,
      toolCalls,
    },
  });

  return mapStoredMessage(saved);
}

const quick = (id, label, value = label) => ({ id, label, value });
const ACTIVE_AFTER_SALES_STATUSES = { notIn: ["COMPLETED", "REJECTED", "CANCELLED"] };

async function findActiveAfterSalesCase(userId, state = {}) {
  if (!userId || (!state.orderItemId && !state.posOrderItemId)) return null;

  return prisma.afterSalesCase.findFirst({
    where: {
      customerId: Number(userId),
      ...(state.orderItemId
        ? { orderItemId: Number(state.orderItemId) }
        : { posOrderItemId: Number(state.posOrderItemId) }),
      ...(state.serialNumber ? { serialNumber: state.serialNumber } : {}),
      status: ACTIVE_AFTER_SALES_STATUSES,
    },
    select: {
      id: true,
      code: true,
      status: true,
      requestedAt: true,
    },
    orderBy: { requestedAt: "desc" },
  });
}

function buildExistingAfterSalesDraft(activeCase) {
  const statusLabels = {
    WAITING_FOR_PRODUCT: "Chờ tiếp nhận sản phẩm",
    SERIAL_MISMATCH: "Cần xác minh lại serial",
    PRODUCT_RECEIVED: "Đã tiếp nhận sản phẩm",
    TECH_INSPECTING: "Kỹ thuật đang kiểm tra",
    WAITING_REPLACEMENT_APPROVAL: "Chờ duyệt đổi máy",
    TECH_RECHECK_REQUIRED: "Cần kỹ thuật kiểm tra lại",
    REPLACEMENT_APPROVED: "Đã duyệt đổi máy",
    READY_TO_DELIVER_REPLACEMENT: "Máy thay thế sẵn sàng bàn giao",
    WAITING_CUSTOMER_SUPPLIER_CONFIRMATION: "Chờ khách xác nhận gửi nhà cung cấp",
    WAITING_SUPPLIER_DISPATCH: "Chờ gửi nhà cung cấp",
    SENT_TO_SUPPLIER: "Đã gửi nhà cung cấp",
    READY_TO_RETURN: "Sẵn sàng trả sản phẩm",
  };
  const statusLabel = statusLabels[activeCase.status] || "Đang xử lý";
  return {
    answer: `Sản phẩm này đang có yêu cầu ${activeCase.code} chưa hoàn tất. Trạng thái hiện tại: ${statusLabel}. Bạn không cần tạo thêm yêu cầu mới; hãy mở hồ sơ hiện có để theo dõi hoặc bổ sung thông tin.`,
    actions: [quick(`view-after-sales-${activeCase.id}`, "Xem yêu cầu hiện có", `AFTER_SALES:${activeCase.id}`)],
    sources: [],
    escalate: false,
  };
}
const normalized = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const technicalComplaint = (value) => /(khong len nguon|khong hut|khong ve dock|bao loi|dock khong|robot bi hu|kiem tra may)/.test(normalized(value));
const explicitConfirmation = (value) => ["xac nhan", "xac nhan gui", "xac nhan gui yeu cau", "dong y gui"].includes(normalized(value).trim());
const pickId = (value, prefix) => Number(new RegExp(`${prefix}:(\\d+)`, "i").exec(String(value || ""))?.[1]);

function buildComplaintDescriptionPrompt(category) {
  const normalizedCategory = normalized(category);

  if (normalizedCategory.includes("giao hang")) {
    return "Bạn vui lòng mô tả chi tiết vấn đề giao hàng đã xảy ra, chẳng hạn giao trễ, giao sai sản phẩm hoặc sản phẩm bị ảnh hưởng khi vận chuyển.";
  }

  if (normalizedCategory.includes("thanh toan") || normalizedCategory.includes("hoan tien")) {
    return "Bạn vui lòng mô tả chi tiết vấn đề thanh toán hoặc hoàn tiền đang gặp phải.";
  }

  if (normalizedCategory.includes("phuc vu") || normalizedCategory.includes("trai nghiem")) {
    return "Bạn vui lòng mô tả chi tiết trải nghiệm phục vụ khiến bạn chưa hài lòng.";
  }

  return "Bạn vui lòng mô tả chi tiết vấn đề đã xảy ra để Customer Service hỗ trợ đúng nội dung.";
}

async function updateFlow(session, flowStep, flowState, conversationType = session.conversationType) {
  const changed = await prisma.chatSession.updateMany({ where: { id: session.id, flowVersion: session.flowVersion }, data: { conversationType, flowStep, flowState, flowVersion: { increment: 1 } } });
  if (changed.count !== 1) throw { status: 409, code: "CHAT_FLOW_CHANGED", message: "The support flow changed in another request. Please retry." };
  return { ...session, conversationType, flowStep, flowState, flowVersion: session.flowVersion + 1 };
}

async function createComplaintFromFlow(user, session, state) {
  const assigned = await prisma.user.findFirst({ where: { status: "ACTIVE", role: { name: "CUSTOMER_SERVICE_STAFF" } }, select: { id: true } });
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.customerTicket.create({ data: { customerId: user.id, orderId: state.orderId || null, productId: state.productId || null, branchId: state.branchId || null, assignedServiceId: assigned?.id, type: "COMPLAINT", status: "OPEN", subject: `Khiếu nại: ${state.category}`.slice(0, 200), message: state.description, source: "chat-assistant", metadata: { conversationId: session.publicId, category: state.category } } });
    if (assigned) await tx.notification.create({ data: { userId: assigned.id, title: "Khiếu nại mới", message: `Ticket #${ticket.id} cần Customer Service tiếp nhận`, entityType: "CUSTOMER_TICKET", entityId: ticket.id, actionUrl: "/staff/service-staff" } });
    await tx.auditLog.create({ data: { userId: user.id, module: "complaint", action: "CREATE", description: `Chatbot created complaint #${ticket.id}`, newValue: { ticketId: ticket.id, status: ticket.status } } });
    return ticket;
  });
}

async function handleStructuredSupportFlow({ user, session, message }) {
  if (!["COMPLAINT", "WARRANTY"].includes(session.conversationType)) return null;
  if (!user?.id) return { answer: session.conversationType === "COMPLAINT" ? "Vui lòng đăng nhập để tiếp tục gửi khiếu nại của bạn." : "Vui lòng đăng nhập để tiếp tục quy trình bảo hành và xác minh sản phẩm của bạn.", actions: [quick("login", "Đăng nhập", "Tôi sẽ đăng nhập")], sources: [], escalate: false };
  const state = session.flowState && typeof session.flowState === "object" ? session.flowState : {};

  if (session.conversationType === "COMPLAINT") {
    if (technicalComplaint(message) && session.flowStep !== "SWITCH_CONFIRM") {
      await updateFlow(session, "SWITCH_CONFIRM", { ...state, description: message });
      return { answer: "Vấn đề bạn mô tả liên quan đến tình trạng kỹ thuật. Customer Service không kiểm tra lỗi máy. Bạn có muốn chuyển sang quy trình Bảo hành để Technical tiếp nhận không?", actions: [quick("switch-warranty", "Chuyển sang Bảo hành"), quick("continue-complaint", "Tiếp tục khiếu nại về phục vụ"), quick("cancel", "Hủy")], sources: [], escalate: false };
    }
    if (session.flowStep === "SWITCH_CONFIRM") {
      if (normalized(message).includes("chuyen sang bao hanh")) {
        await updateFlow(session, "ORDER", { carriedDescription: state.description }, "WARRANTY");
        return { answer: "Đã chuyển sang quy trình Bảo hành và giữ lại phần mô tả của bạn. Hãy chọn đơn hàng có sản phẩm cần kiểm tra.", actions: [quick("load-orders", "Chọn đơn hàng", "Hiển thị đơn hàng")], sources: [], escalate: false };
      }
      await updateFlow(session, "DESCRIPTION", { ...state, category: state.category || "Trải nghiệm phục vụ" });
      return { answer: "Bạn muốn phản ánh về cách phục vụ hoặc quá trình xử lý nào?", actions: [], sources: [], escalate: false };
    }
    if (session.flowStep === "CATEGORY") {
      await updateFlow(session, "DESCRIPTION", { ...state, category: message });
      return { answer: buildComplaintDescriptionPrompt(message), actions: [], sources: [], escalate: false };
    }
    if (session.flowStep === "DESCRIPTION") {
      const next = { ...state, description: message };
      await updateFlow(session, "CONFIRM", next);
      return { answer: `Thông tin khiếu nại:\n\n- Nhóm: ${next.category}\n- Nội dung: ${next.description}\n\nChỉ tạo ticket sau khi bạn xác nhận.`, actions: [quick("confirm", "Xác nhận gửi"), quick("edit", "Chỉnh sửa"), quick("cancel", "Hủy")], sources: [], escalate: false };
    }
    if (session.flowStep === "CONFIRM") {
      if (normalized(message).includes("chinh sua")) { await updateFlow(session, "DESCRIPTION", state); return { answer: "Hãy nhập lại nội dung khiếu nại bạn muốn gửi.", actions: [], sources: [], escalate: false }; }
      if (normalized(message).includes("huy")) { await updateFlow(session, "CANCELLED", state); return { answer: "Đã hủy yêu cầu khiếu nại.", actions: [], sources: [], escalate: false }; }
      if (!explicitConfirmation(message)) return { answer: "Mình chưa gửi khiếu nại. Hãy chọn “Xác nhận gửi” nếu thông tin đã đúng, hoặc chọn chỉnh sửa/hủy.", actions: [quick("confirm", "Xác nhận gửi"), quick("edit", "Chỉnh sửa"), quick("cancel", "Hủy")], sources: [], escalate: false };
      const submitting = await updateFlow(session, "SUBMITTING", state);
      let ticket;
      try {
        ticket = await createComplaintFromFlow(user, session, state);
      } catch (error) {
        await updateFlow(submitting, "CONFIRM", state);
        throw error;
      }
      await prisma.chatSession.update({ where: { id: session.id }, data: { flowStep: "SUBMITTED", flowState: { ...state, ticketId: ticket.id }, flowVersion: { increment: 1 } } });
      return { answer: `Khiếu nại #${ticket.id} đã được gửi đến Customer Service. Bạn có thể theo dõi trong lịch sử hỗ trợ.`, actions: [], sources: [], escalate: false };
    }
  }

  if (session.conversationType === "WARRANTY") {
    if (session.flowStep === "ORDER") {
      const selectedId = pickId(message, "ORDER");
      if (!selectedId) {
        const orders = await prisma.order.findMany({ where: { customerId: user.id, status: "DELIVERED" }, include: { items: { include: { product: true, serials: true } } }, orderBy: { deliveredAt: "desc" }, take: 8 });
        return { answer: orders.length ? "Chọn đơn hàng có sản phẩm cần kiểm tra:" : "Bạn chưa có đơn hàng đã giao đủ điều kiện tạo yêu cầu bảo hành.", actions: orders.map((order) => quick(`order-${order.id}`, `${order.code} · ${new Date(order.deliveredAt || order.createdAt).toLocaleDateString("vi-VN")}`, `ORDER:${order.id}`)), sources: [], escalate: false };
      }
      const order = await prisma.order.findFirst({ where: { id: selectedId, customerId: user.id, status: "DELIVERED" }, include: { items: { include: { product: true, serials: true } } } });
      if (!order) return { answer: "Đơn hàng không hợp lệ hoặc không thuộc tài khoản của bạn.", actions: [quick("reload", "Chọn lại đơn hàng", "Hiển thị đơn hàng")], sources: [], escalate: false };
      await updateFlow(session, "PRODUCT", { ...state, orderId: order.id });
      return { answer: "Chọn sản phẩm cần Technical kiểm tra:", actions: order.items.map((item) => quick(`item-${item.id}`, `${item.product.name} · SL ${item.quantity}`, `ITEM:${item.id}`)), sources: [], escalate: false };
    }
    if (session.flowStep === "PRODUCT") {
      const itemId = pickId(message, "ITEM");
      const order = await prisma.order.findFirst({ where: { id: state.orderId, customerId: user.id, status: "DELIVERED" }, include: { items: { include: { product: true, serials: true } } } });
      const item = order?.items.find((row) => row.id === itemId);
      if (!item) return { answer: "Sản phẩm không thuộc đơn hàng đã chọn.", actions: [], sources: [], escalate: false };
      const deviceUnits = listDeviceUnits("ONLINE", item);
      const activeCases = await prisma.afterSalesCase.findMany({ where: { customerId: user.id, orderItemId: item.id, status: ACTIVE_AFTER_SALES_STATUSES }, select: { id: true, code: true, status: true, serialNumber: true, requestedAt: true } });
      await updateFlow(session, "DEVICE", { ...state, orderItemId: item.id, productId: item.productId, productName: item.product.name });
      return {
        answer: `Chọn mã thiết bị ${item.product.name} cần bảo hành:`,
        actions: deviceUnits.map((unit) => {
          const activeCase = activeCases.find((entry) => entry.serialNumber === unit.deviceCode);
          const label = `Thiết bị ${unit.unitIndex} · ${unit.deviceCode}${activeCase ? ` · Đang xử lý ${activeCase.code}` : ""}`;
          return quick(`device-${unit.unitIndex}`, label, `DEVICE:${unit.unitIndex}`);
        }),
        sources: [],
        escalate: false,
      };
    }
    if (session.flowStep === "DEVICE") {
      const selectedUnitIndex = pickId(message, "DEVICE");
      const order = await prisma.order.findFirst({ where: { id: state.orderId, customerId: user.id, status: "DELIVERED" }, include: { items: { include: { product: true } } } });
      const item = order?.items.find((row) => row.id === Number(state.orderItemId));
      const deviceUnits = item ? listDeviceUnits("ONLINE", item) : [];
      const selectedDevice = deviceUnits.find((unit) => unit.unitIndex === selectedUnitIndex);
      if (!item || !selectedDevice) {
        return { answer: "Vui lòng chọn một mã thiết bị trong danh sách.", actions: deviceUnits.map((unit) => quick(`device-${unit.unitIndex}`, `Thiết bị ${unit.unitIndex} · ${unit.deviceCode}`, `DEVICE:${unit.unitIndex}`)), sources: [], escalate: false };
      }
      const activeCase = await findActiveAfterSalesCase(user.id, { orderItemId: item.id, serialNumber: selectedDevice.deviceCode });
      if (activeCase) {
        await updateFlow(session, "EXISTING_CASE", { ...state, serialNumber: selectedDevice.deviceCode, activeCaseId: activeCase.id });
        return buildExistingAfterSalesDraft(activeCase);
      }
      const start = order.deliveredAt || order.updatedAt; const end = new Date(start); end.setMonth(end.getMonth() + Number(item.product.warrantyMonths || 24)); const coverage = end >= new Date() ? "ACTIVE" : "EXPIRED";
      const next = { ...state, orderItemId: item.id, productId: item.productId, productName: item.product.name, serialNumber: selectedDevice.deviceCode, warrantyStatus: coverage, warrantyStartDate: new Date(start).toISOString(), warrantyEndDate: end.toISOString() };
      await updateFlow(session, "ISSUE", next);
      return { answer: `${item.product.name}\nMã thiết bị: ${selectedDevice.deviceCode}\nBắt đầu bảo hành: ${new Date(start).toLocaleDateString("vi-VN")}\nHết hạn: ${end.toLocaleDateString("vi-VN")}\nTrạng thái: ${coverage === "ACTIVE" ? "Còn bảo hành" : "Đã hết bảo hành"}\n\nSản phẩm đang gặp vấn đề nào?`, actions: ["Không lên nguồn", "Không hút bụi", "Không quay về dock", "Báo mã lỗi", "Không kết nối ứng dụng", "Tiếng động bất thường", "Dock không hoạt động", "Vấn đề khác"].map((label, index) => quick(`issue-${index}`, label)), sources: [], escalate: false };
    }
    if (session.flowStep === "ISSUE") { await updateFlow(session, "DESCRIPTION", { ...state, issueCategory: message }); return { answer: "Vui lòng mô tả thêm biểu hiện và thời điểm lỗi bắt đầu xảy ra.", actions: [], sources: [], escalate: false }; }
    if (session.flowStep === "DESCRIPTION") { await updateFlow(session, "DELIVERY", { ...state, description: state.carriedDescription || message }); return { answer: "Bạn muốn gửi sản phẩm đến chi nhánh bằng cách nào?", actions: [quick("dropoff", "Tôi tự mang máy đến", "SELF_DROPOFF"), quick("pickup", "Yêu cầu đơn vị vận chuyển", "CARRIER_PICKUP")], sources: [], escalate: false }; }
    if (session.flowStep === "DELIVERY") {
      const deliveryMethod = String(message).includes("CARRIER_PICKUP") ? "CARRIER_PICKUP" : "SELF_DROPOFF"; const next = { ...state, deliveryMethod };
      await updateFlow(session, "CONFIRM", next);
      return { answer: `Thông tin yêu cầu:\n- Sản phẩm: ${next.productName}\n- Mã thiết bị: ${next.serialNumber}\n- Bảo hành: ${next.warrantyStatus === "ACTIVE" ? "Còn hạn" : "Hết hạn"}\n- Lỗi: ${next.issueCategory}\n- Cách gửi: ${deliveryMethod === "SELF_DROPOFF" ? "Tự mang đến chi nhánh" : "Yêu cầu nhận máy"}\n\nXác nhận gửi yêu cầu?`, actions: [quick("confirm", "Xác nhận gửi yêu cầu"), quick("cancel", "Hủy")], sources: [], escalate: false };
    }
    if (session.flowStep === "CONFIRM") {
      if (normalized(message).includes("huy")) { await updateFlow(session, "CANCELLED", state); return { answer: "Đã hủy yêu cầu bảo hành.", actions: [], sources: [], escalate: false }; }
      if (!explicitConfirmation(message)) return { answer: "Mình chưa tạo yêu cầu. Hãy chọn “Xác nhận gửi yêu cầu” nếu thông tin đã đúng, hoặc chọn hủy.", actions: [quick("confirm", "Xác nhận gửi yêu cầu"), quick("cancel", "Hủy")], sources: [], escalate: false };
      const submitting = await updateFlow(session, "SUBMITTING", state);
      let created;
      try {
        created = await afterSalesService.createSelf(user.id, { orderId: state.orderId, orderItemId: state.orderItemId, productId: state.productId, type: "WARRANTY", componentType: "MAIN_DEVICE", requestedQuantity: 1, deviceCode: state.serialNumber || undefined, issueCategory: state.issueCategory, deliveryMethod: state.deliveryMethod, reason: state.description });
      } catch (error) {
        if (["AFTER_SALES_QUANTITY_EXCEEDED", "SERIAL_ALREADY_IN_ACTIVE_CASE", "DEVICE_ALREADY_IN_ACTIVE_CASE"].includes(error?.code)) {
          const activeCase = await findActiveAfterSalesCase(user.id, state);
          if (activeCase) {
            await updateFlow(submitting, "EXISTING_CASE", { ...state, activeCaseId: activeCase.id });
            return buildExistingAfterSalesDraft(activeCase);
          }
        }
        await updateFlow(submitting, "CONFIRM", state);
        throw error;
      }
      await prisma.chatSession.update({ where: { id: session.id }, data: { flowStep: "SUBMITTED", flowState: { ...state, caseId: created.id }, flowVersion: { increment: 1 } } });
      return { answer: `Yêu cầu ${created.code} đã được tạo và chuyển trực tiếp đến Technical. Trạng thái hiện tại: chờ nhận sản phẩm.`, actions: [], sources: [], escalate: false };
    }
  }
  return { answer: "Quy trình này đã hoàn tất. Bạn có thể mở một yêu cầu hỗ trợ mới từ menu Hỗ trợ.", actions: [], sources: [], escalate: false };
}

async function sendMessage(user, payload = {}) {
  const message = String(payload.message || "").trim();
  if (!message) {
    throw { status: 400, message: "Chat message is required" };
  }

  const resolvedSession = payload.sessionId
    ? await resolveSessionByPublicId(payload.sessionId)
    : await prisma.chatSession.create({
        data: {
          customerId: user?.id ? Number(user.id) : null,
          locale: "vi-VN",
        },
      });
  const session = await authorizeSessionAccess(resolvedSession, user, payload.sessionAccessToken);

  const pendingConfirmation = getPendingTicketConfirmation(session);
  const userMessage = await prisma.chatMessage.create({
    data: {
      sessionId: session.id,
      role: "USER",
      content: message,
      metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : null,
    },
  });

  let workingSession = session;
  if (!session.title) {
    workingSession = await prisma.chatSession.update({
      where: { id: session.id },
      data: {
        title: deriveSessionTitle(message),
      },
    });
  }

  const recentMessages = await prisma.chatMessage.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: "desc" },
    take: 12,
  });

  const { intent } = detectChatIntent(message);
  let draft;
  let executedTools = [];
  let nextPendingConfirmation = null;

  const structuredDraft = await handleStructuredSupportFlow({ user, session: workingSession, message });
  if (structuredDraft) {
    draft = structuredDraft;
  } else if (pendingConfirmation && isTicketConfirmationMessage(message)) {
    const toolState = createEmptyToolState();
    const toolCall = {
      name: pendingConfirmation.toolName,
      arguments: JSON.stringify({
        ...pendingConfirmation.args,
        confirmedByUser: true,
      }),
    };
    const result = await executeToolCall(toolCall, { user, toolState, currentMessage: message });
    executedTools = [
      {
        callId: null,
        name: toolCall.name,
        arguments: parseJsonArguments(toolCall.arguments),
        result,
      },
    ];
    draft = result?.ok
      ? buildTicketCreatedDraft(result.data, pendingConfirmation)
      : {
          answer:
            result?.error ||
            "Mình chưa thể tạo ticket lúc này. Bạn thử lại sau hoặc chuyển sang tạo ticket thủ công giúp mình nhé.",
          actions: [],
          sources: [],
          escalate: false,
        };
  } else if (pendingConfirmation && isTicketCancellationMessage(message)) {
    draft = buildTicketCancelledDraft();
  } else {
    const orchestrated = await orchestrateAssistantReply({
      message,
      intent,
      authenticated: Boolean(user?.id),
      recentMessages: recentMessages.reverse().map(mapStoredMessage),
      user,
    });
    draft = orchestrated.draft;
    executedTools = orchestrated.executedTools;
    nextPendingConfirmation = orchestrated.pendingConfirmation;
  }

  if (pendingConfirmation || nextPendingConfirmation) {
    workingSession = await updateSessionPendingConfirmation(session.id, nextPendingConfirmation);
  }

  const assistantMessage = await createAssistantMessage(session.id, {
    intent,
    answer: draft.answer,
    actions: draft.actions,
    sources: draft.sources,
    toolCalls: executedTools,
  });

  return {
    session: {
      id: workingSession.publicId,
      title: workingSession.title || deriveSessionTitle(message),
      status: workingSession.status,
      locale: workingSession.locale,
      metadata: workingSession.metadata,
      createdAt: workingSession.createdAt,
      updatedAt: workingSession.updatedAt,
    },
    userMessage: mapStoredMessage(userMessage),
    assistantMessage,
    intent,
  };
}

export { createSession, listSessionMessages, sendMessage };
