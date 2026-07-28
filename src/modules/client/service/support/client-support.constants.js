const SUPPORT_INTENT_RULES = [
  { type: "WARRANTY", keywords: ["bao hanh", "warranty", "yeu cau bao hanh"] },
  { type: "PRODUCT_FAULT", keywords: ["bao loi", "loi", "hong", "khong hoat dong", "khong chay", "khong sac"] },
  { type: "ORDER_SUPPORT", keywords: ["don hang", "giao hang", "ship", "thanh toan", "huy don", "chua nhan"] },
  { type: "FEEDBACK", keywords: ["gop y", "phan hoi", "danh gia", "feedback"] },
];

const ASSISTANT_KNOWLEDGE_TOPICS = {
  GENERAL_HELP: "GENERAL_HELP",
  PRODUCT_ADVICE: "PRODUCT_ADVICE",
  WARRANTY_POLICY: "WARRANTY_POLICY",
  ORDER_GUIDANCE: "ORDER_GUIDANCE",
};

const SUPPORT_ASSISTANT_AI_MODES = new Set(["DISABLED", "ON_DEMAND", "ALWAYS"]);

export {
  ASSISTANT_KNOWLEDGE_TOPICS,
  SUPPORT_ASSISTANT_AI_MODES,
  SUPPORT_INTENT_RULES,
};
