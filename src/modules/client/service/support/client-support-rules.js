export {
  buildAssistantReply,
} from "./client-support-reply.rules.js";
export {
  buildKnowledgeAssistantReply,
  detectAssistantKnowledgeTopic,
  shouldAutoCreateTicket,
} from "./client-support-knowledge.rules.js";
export {
  buildRuleBasedFollowUpQuestion,
  detectRuleBasedMissingFields,
  inferSupportIntent,
} from "./client-support-intent.rules.js";
export {
  buildAssistantSubject,
  chooseBestOrderMatch,
} from "./client-support-matching.rules.js";
export {
  deriveAiSuggestedDepartment,
  normalizeAssistantIntent,
  sanitizeAssistantCustomerSummary,
  shouldUseOpenAIForSupport,
} from "./client-support-ai-policy.rules.js";
