import { CHAT_INTENTS } from "../domain/chat.intent.js";
import { createAction } from "./chat-ticket-confirmation.service.js";

function createEmptyToolState() {
  return {
    knowledgeResults: [],
    products: [],
    recommendations: [],
    recommendationProfile: null,
    productComparison: [],
    productDetails: [],
    recentOrders: [],
    matchedOrders: [],
    createdTickets: [],
    policyArticles: [],
  };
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

function formatPrice(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0
    ? `${new Intl.NumberFormat("vi-VN").format(numeric)} ₫`
    : "Giá cần được xác nhận";
}

function createProductAction(product) {
  if (!product?.href) return null;
  return createAction(
    `view-product-${product.id || product.slug}`,
    `Xem ${product.name}`,
    product.href,
  );
}

function createProductSource(product) {
  if (!product?.href) return null;
  return {
    id: `product-${product.id || product.slug}`,
    title: product.name,
    category: "PRODUCT",
    url: product.href,
  };
}

function withRecommendationActions(draft, recommendations = []) {
  const productActions = recommendations.map(createProductAction).filter(Boolean);
  if (!productActions.length) return draft;

  const seen = new Set();
  const actions = [...productActions, ...(Array.isArray(draft.actions) ? draft.actions : [])]
    .filter((action) => {
      const key = `${action?.id || ""}:${action?.value || ""}`;
      if (!action?.id || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 4);

  return { ...draft, actions };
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
  const recommendations = Array.isArray(toolContext.recommendations) ? toolContext.recommendations.slice(0, 3) : [];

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

  if (intent === CHAT_INTENTS.PRODUCT_ADVICE && recommendations.length) {
    const recommendationLines = recommendations.map((product, index) => {
      const reason = Array.isArray(product.recommendationReasons) && product.recommendationReasons.length
        ? ` ${product.recommendationReasons.join("; ")}.`
        : "";
      return `${index + 1}. ${product.name} — ${formatPrice(product.priceOnline)}.${reason}`;
    });
    const productSources = recommendations.map(createProductSource).filter(Boolean);

    return withRecommendationActions({
      answer: `Dựa trên nhu cầu bạn mô tả, mình gợi ý các sản phẩm đang bán:\n${recommendationLines.join("\n")}`,
      actions: [],
      sources: [...(topKnowledge ? [createSource(topKnowledge)] : []), ...productSources].slice(0, 6),
      escalate: false,
    }, recommendations);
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

  if (name === "recommendProducts") {
    return (Array.isArray(result.data?.items) ? result.data.items : [])
      .map(createProductSource)
      .filter(Boolean);
  }

  return [];
}

function buildToolSummary(toolState) {
  return {
    knowledgeResults: toolState.knowledgeResults,
    products: toolState.products,
    recommendations: toolState.recommendations,
    recommendationProfile: toolState.recommendationProfile,
    productComparison: toolState.productComparison,
    productDetails: toolState.productDetails,
    recentOrders: toolState.recentOrders,
    matchedOrders: toolState.matchedOrders,
    createdTickets: toolState.createdTickets,
    policyArticles: toolState.policyArticles,
  };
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

export {
  buildFallbackAnswer,
  buildToolSummary,
  collectFunctionCalls,
  createEmptyToolState,
  extractSourcesFromToolResult,
  getStructuredResponseSchema,
  parseStructuredAssistantOutput,
  withRecommendationActions,
};
