const CHAT_INTENTS = {
  GENERAL_SITE_HELP: "GENERAL_SITE_HELP",
  PRODUCT_ADVICE: "PRODUCT_ADVICE",
  PRODUCT_COMPARISON: "PRODUCT_COMPARISON",
  ORDER_SUPPORT: "ORDER_SUPPORT",
  POLICY_FAQ: "POLICY_FAQ",
  SERVICE_SUPPORT: "SERVICE_SUPPORT",
  WARRANTY_SUPPORT: "WARRANTY_SUPPORT",
};

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function detectChatIntent(message) {
  const normalized = normalizeText(message);

  if (!normalized) {
    return { intent: CHAT_INTENTS.GENERAL_SITE_HELP, confidence: 0.2 };
  }

  if (/(?:so sanh|khac nhau|chon giua|vs\b|voi nhau)/.test(normalized)) {
    return { intent: CHAT_INTENTS.PRODUCT_COMPARISON, confidence: 0.88 };
  }

  if (/(?:bao hanh|warranty|dieu kien bao hanh|thoi han bao hanh)/.test(normalized)) {
    return { intent: CHAT_INTENTS.WARRANTY_SUPPORT, confidence: 0.84 };
  }

  if (/(?:don hang|ma don|so dien thoai dat hang|giao hang|thanh toan|kiem tra don)/.test(normalized)) {
    return { intent: CHAT_INTENTS.ORDER_SUPPORT, confidence: 0.86 };
  }

  if (/(?:loi may|hong|khong hoat dong|khong sac|bao loi|ticket|bao loi|sua chua|service)/.test(normalized)) {
    return { intent: CHAT_INTENTS.SERVICE_SUPPORT, confidence: 0.84 };
  }

  if (/(?:chinh sach|doi tra|return|shipping|van chuyen|payment|thanh toan|faq|cau hoi thuong gap)/.test(normalized)) {
    return { intent: CHAT_INTENTS.POLICY_FAQ, confidence: 0.8 };
  }

  if (/(?:san pham|model|tu van|goi y|phu hop|robot hut bui|dock|phu kien)/.test(normalized)) {
    return { intent: CHAT_INTENTS.PRODUCT_ADVICE, confidence: 0.78 };
  }

  return { intent: CHAT_INTENTS.GENERAL_SITE_HELP, confidence: 0.56 };
}

export { CHAT_INTENTS, detectChatIntent, normalizeText };
