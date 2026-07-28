export {
  buildAssistantReply,
} from "./rules/support-reply.rules.js";
export {
  buildKnowledgeAssistantReply,
  detectAssistantKnowledgeTopic,
  shouldAutoCreateTicket,
} from "./rules/support-knowledge.rules.js";
export {
  buildRuleBasedFollowUpQuestion,
  detectRuleBasedMissingFields,
  inferSupportIntent,
} from "./rules/support-intent.rules.js";
export {
  buildAssistantSubject,
  chooseBestOrderMatch,
} from "./rules/support-matching.rules.js";
export {
  deriveAiSuggestedDepartment,
  normalizeAssistantIntent,
  sanitizeAssistantCustomerSummary,
  shouldUseOpenAIForSupport,
} from "./rules/support-ai-policy.rules.js";
