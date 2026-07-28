import { ROLES } from "@/shared/constants/roles.js";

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

export { buildAssistantReply };
