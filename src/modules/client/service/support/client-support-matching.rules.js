import { normalizeText } from "@/modules/client/service/client-service.helpers.js";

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

export {
  buildAssistantSubject,
  chooseBestOrderMatch,
  extractOrderCodeCandidates,
};
