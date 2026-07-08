import OpenAI from "openai";

import env from "@/config/env.js";

let client;

function getOpenAIClient() {
  if (!env.OPENAI_API_KEY) return null;

  if (!client) {
    client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
    });
  }

  return client;
}

function extractJsonObject(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    const matched = text.match(/\{[\s\S]*\}/);
    if (!matched) return null;

    try {
      return JSON.parse(matched[0]);
    } catch {
      return null;
    }
  }
}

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

  const prompt = [
    "Bạn là trợ lý phân luồng ticket cho hệ thống Roborock.",
    "Nhiệm vụ: đọc mô tả của khách hàng, suy luận loại yêu cầu, phát hiện mã đơn hàng hoặc sản phẩm được nhắc tới, nhưng không được bịa dữ liệu ngoài danh sách đơn được cung cấp.",
    "Chỉ trả về JSON hợp lệ, không markdown, không giải thích thêm.",
    'Schema JSON: {"intent":"GENERAL|ORDER_SUPPORT|PRODUCT_FAULT|WARRANTY|FEEDBACK","confidence":0.0,"customerSummary":"string","reason":"string","mentionedOrderCode":"string|null","mentionedProductHints":["string"]}',
    "Nếu không chắc, dùng GENERAL hoặc ORDER_SUPPORT với confidence thấp hơn.",
    "",
    `Mô tả khách hàng: ${message}`,
    "",
    `Đơn hàng gần đây: ${JSON.stringify(compactOrders)}`,
  ].join("\n");

  const response = await openai.responses.create({
    model: env.SUPPORT_ASSISTANT_OPENAI_MODEL,
    input: prompt,
  });

  return extractJsonObject(response.output_text);
}

export { analyzeSupportMessageWithOpenAI, getOpenAIClient };
