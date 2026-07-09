import OpenAI from "openai";

import env from "@/config/env.js";

let client;

function getOpenAIClient() {
  if (env.SUPPORT_ASSISTANT_AI_MODE === "DISABLED") return null;
  if (!env.OPENAI_API_KEY) return null;

  if (!client) {
    client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
    });
  }

  return client;
}

const supportTicketAnalysisSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "intent",
    "confidence",
    "customerSummary",
    "reason",
    "mentionedOrderCode",
    "mentionedProductHints",
    "suggestedSubject",
    "suggestedMessage",
    "needsMoreInfo",
    "followUpQuestion",
    "missingFields",
  ],
  properties: {
    intent: {
      type: "string",
      enum: ["GENERAL", "ORDER_SUPPORT", "PRODUCT_FAULT", "WARRANTY", "FEEDBACK"],
    },
    confidence: {
      type: "number",
      minimum: 0,
      maximum: 1,
    },
    customerSummary: {
      type: "string",
    },
    reason: {
      type: "string",
    },
    mentionedOrderCode: {
      type: ["string", "null"],
    },
    mentionedProductHints: {
      type: "array",
      items: {
        type: "string",
      },
    },
    suggestedSubject: {
      type: "string",
    },
    suggestedMessage: {
      type: "string",
    },
    needsMoreInfo: {
      type: "boolean",
    },
    followUpQuestion: {
      type: ["string", "null"],
    },
    missingFields: {
      type: "array",
      items: {
        type: "string",
        enum: [
          "ORDER_REFERENCE",
          "PRODUCT_NAME",
          "ISSUE_DETAILS",
          "PURCHASE_TIME",
          "CONTACT_PREFERENCE",
          "WARRANTY_CONTEXT",
        ],
      },
    },
  },
};

async function analyzeSupportMessageWithOpenAI({ message, orders = [] }) {
  const openai = getOpenAIClient();
  if (!openai) return null;

  const compactOrders = orders.slice(0, 12).map((order) => ({
    id: order.id,
    code: order.code,
    status: order.status,
    branchName: order.branch?.name || null,
    createdAt: order.createdAt,
    products: (order.items || []).map((item) => ({
      id: item.product?.id || item.productId || null,
      name: item.product?.name || null,
      sku: item.product?.sku || null,
      quantity: item.quantity || 0,
    })),
  }));

  try {
    const response = await openai.responses.create({
      model: env.SUPPORT_ASSISTANT_OPENAI_MODEL,
      store: false,
      temperature: 0.2,
      input: [
        {
          role: "system",
          content: [
            "Bạn là trợ lý phân luồng ticket cho hệ thống Roborock.",
            "Nhiệm vụ: đọc mô tả của khách hàng, suy luận loại yêu cầu, phát hiện mã đơn hàng hoặc sản phẩm được nhắc tới.",
            "Không được bịa dữ liệu ngoài danh sách đơn hàng được cung cấp.",
            "Nếu không chắc, dùng GENERAL hoặc ORDER_SUPPORT với confidence thấp hơn.",
            "Luôn trả thêm suggestedSubject và suggestedMessage bằng tiếng Việt, ngắn gọn, rõ nghĩa, sẵn sàng để tạo ticket thật.",
            "Luôn viết theo giọng chat trực tiếp với khách hàng, xưng tôi và gọi bạn/anh/chị tự nhiên.",
            "Không được dùng văn phong nội bộ như 'Khách cần...', 'Trường hợp này phù hợp để service tiếp nhận', hoặc mô tả khách hàng ở ngôi thứ ba.",
            "Nếu thông tin hiện tại chưa đủ để tạo ticket chính xác, đặt needsMoreInfo=true.",
            "Khi needsMoreInfo=true, followUpQuestion phải là đúng 1 câu hỏi ngắn bằng tiếng Việt để hỏi tiếp khách hàng.",
            "Khi needsMoreInfo=true, missingFields phải nêu rõ còn thiếu thông tin gì như mã đơn, tên sản phẩm, thời gian mua, chi tiết lỗi.",
            "Với ORDER_SUPPORT, nếu chưa xác định được đúng đơn hàng thì thường cần hỏi thêm ORDER_REFERENCE hoặc PURCHASE_TIME.",
            "Với PRODUCT_FAULT hoặc WARRANTY, nếu chưa rõ đơn hàng hoặc sản phẩm thì phải hỏi thêm trước, không nên coi như đã đủ dữ liệu.",
            "Với PRODUCT_FAULT hoặc WARRANTY, nếu ảnh/video có thể giúp xác minh lỗi thì followUpQuestion có thể mời khách đính kèm ảnh/video chứng minh nếu có.",
            "Khi gợi ý đính kèm ảnh/video, phải nói rõ rằng nếu khách không có thì chỉ cần trả lời bằng chữ những gì họ biết.",
          ].join("\n"),
        },
        {
          role: "user",
          content: JSON.stringify({
            message,
            recentOrders: compactOrders,
          }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "support_ticket_analysis",
          strict: true,
          schema: supportTicketAnalysisSchema,
        },
      },
    });

    return JSON.parse(response.output_text);
  } catch (error) {
    console.error("OpenAI support ticket analysis failed:", error);
    return null;
  }
}

export { analyzeSupportMessageWithOpenAI, getOpenAIClient };
