import { normalizeText } from "@/modules/client/service/client-service.helpers.js";
import { ASSISTANT_KNOWLEDGE_TOPICS } from "./client-support.constants.js";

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

export {
  buildKnowledgeAssistantReply,
  detectAssistantKnowledgeTopic,
  shouldAutoCreateTicket,
};
