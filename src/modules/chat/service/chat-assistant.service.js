import env from "@/config/env.js";
import { getOpenAIClient } from "@/shared/services/openai.service.js";

import { CHAT_INTENTS } from "../domain/chat.intent.js";
import { buildChatSystemPrompt } from "../domain/chat.prompt.js";
import { getToolDefinitions } from "./chat-tool-definitions.js";
import {
  buildFallbackAnswer,
  buildToolSummary,
  collectFunctionCalls,
  createEmptyToolState,
  extractSourcesFromToolResult,
  getStructuredResponseSchema,
  parseStructuredAssistantOutput,
  withRecommendationActions,
} from "./chat-response-builder.js";
import {
  buildTicketConfirmationDraft,
  buildTicketCancelledDraft,
  buildTicketCreatedDraft,
  getPendingTicketConfirmation,
  isTicketCancellationMessage,
  isTicketConfirmationMessage,
  updateSessionPendingConfirmation,
} from "./chat-ticket-confirmation.service.js";
import { executeToolCall, parseJsonArguments } from "./chat-tool-executor.service.js";

const MAX_TOOL_ROUNDS = 6;

const KNOWLEDGE_CATEGORIES_BY_INTENT = {
  [CHAT_INTENTS.PRODUCT_ADVICE]: ["PRODUCT_GUIDE", "PRODUCT_COMPARISON"],
  [CHAT_INTENTS.PRODUCT_COMPARISON]: ["PRODUCT_GUIDE", "PRODUCT_COMPARISON"],
  [CHAT_INTENTS.ORDER_SUPPORT]: ["ORDER_GUIDE", "PAYMENT", "SHIPPING"],
  [CHAT_INTENTS.POLICY_FAQ]: ["PAYMENT", "SHIPPING", "WARRANTY", "RETURN_POLICY", "FAQ"],
  [CHAT_INTENTS.SERVICE_SUPPORT]: ["TROUBLESHOOTING", "WARRANTY", "FAQ"],
  [CHAT_INTENTS.WARRANTY_SUPPORT]: ["WARRANTY", "TROUBLESHOOTING", "FAQ"],
  [CHAT_INTENTS.GENERAL_SITE_HELP]: ["WEBSITE_HELP", "FAQ"],
};

function getGroundingToolCalls({ message, intent }) {
  const query = String(message || "").trim();
  if (query.length < 3) return [];

  const categories = KNOWLEDGE_CATEGORIES_BY_INTENT[intent];
  const calls = [{
    name: "searchKnowledgeBase",
    arguments: JSON.stringify({
      query,
      ...(Array.isArray(categories) && categories.length ? { categories } : {}),
    }),
  }];

  if (intent === CHAT_INTENTS.PRODUCT_ADVICE) {
    calls.push({
      name: "recommendProducts",
      arguments: JSON.stringify({ query }),
    });
  }

  return calls;
}

async function hydrateGroundedContext({ message, intent, user, toolState }) {
  const executedTools = [];

  for (const toolCall of getGroundingToolCalls({ message, intent })) {
    const result = await executeToolCall(toolCall, { user, toolState, currentMessage: message });
    executedTools.push({
      callId: null,
      name: toolCall.name,
      arguments: parseJsonArguments(toolCall.arguments),
      result,
    });
  }

  return executedTools;
}

async function orchestrateAssistantReply({ message, intent, authenticated, recentMessages, user }) {
  const openai = getOpenAIClient();
  const toolState = createEmptyToolState();
  const executedTools = await hydrateGroundedContext({ message, intent, user, toolState });
  const shouldStoreResponses = true;
  const buildGroundedFallback = () => ({
    draft: buildFallbackAnswer({
      intent,
      message,
      toolContext: buildToolSummary(toolState),
      authenticated,
    }),
    toolState,
    executedTools,
    pendingConfirmation: null,
  });

  if (!openai) {
    return buildGroundedFallback();
  }

  try {
    const instructions = buildChatSystemPrompt({
      intent,
      authenticated,
      recentMessages,
      groundedContext: buildToolSummary(toolState),
    });
    const toolsDefinition = getToolDefinitions();

    let response = await openai.responses.create({
      model: env.CHAT_ASSISTANT_OPENAI_MODEL,
      temperature: 0.2,
      store: shouldStoreResponses,
      instructions,
      input: String(message || ""),
      tools: toolsDefinition,
      parallel_tool_calls: false,
      max_tool_calls: 8,
      text: { format: getStructuredResponseSchema() },
    });

    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      const functionCalls = collectFunctionCalls(response);
      if (!functionCalls.length) break;

      const outputs = [];

      for (const toolCall of functionCalls) {
        const result = await executeToolCall(toolCall, { user, toolState, currentMessage: message });
        executedTools.push({
          callId: toolCall.call_id,
          name: toolCall.name,
          arguments: parseJsonArguments(toolCall.arguments),
          result,
        });
        outputs.push({
          type: "function_call_output",
          call_id: toolCall.call_id,
          output: JSON.stringify(result),
        });
      }

      response = await openai.responses.create({
        model: env.CHAT_ASSISTANT_OPENAI_MODEL,
        temperature: 0.2,
        store: shouldStoreResponses,
        instructions,
        previous_response_id: response.id,
        input: outputs,
        tools: toolsDefinition,
        parallel_tool_calls: false,
        max_tool_calls: 8,
        text: { format: getStructuredResponseSchema() },
      });
    }

    const pendingConfirmationTool = executedTools.find((toolCall) => toolCall?.result?.requiresConfirmation);
    if (pendingConfirmationTool?.result?.confirmation) {
      return {
        draft: buildTicketConfirmationDraft(pendingConfirmationTool.result.confirmation),
        toolState,
        executedTools,
        pendingConfirmation: pendingConfirmationTool.result.confirmation,
      };
    }

    const fallback = buildFallbackAnswer({
      intent,
      message,
      toolContext: buildToolSummary(toolState),
      authenticated,
    });
    const draft = withRecommendationActions(
      parseStructuredAssistantOutput(response, fallback),
      toolState.recommendations,
    );

    if (!draft.sources.length) {
      const sourceMap = new Map();
      for (const toolCall of executedTools) {
        for (const source of extractSourcesFromToolResult(toolCall.name, toolCall.result)) {
          if (!sourceMap.has(source.id)) {
            sourceMap.set(source.id, source);
          }
        }
      }
      draft.sources = [...sourceMap.values()].slice(0, 6);
    }

    return { draft, toolState, executedTools, pendingConfirmation: null };
  } catch (error) {
    console.error("Chat assistant OpenAI orchestration failed:", error?.message || error);
    return buildGroundedFallback();
  }
}

export {
  buildTicketCancelledDraft,
  buildTicketCreatedDraft,
  createEmptyToolState,
  executeToolCall,
  getPendingTicketConfirmation,
  isTicketCancellationMessage,
  isTicketConfirmationMessage,
  orchestrateAssistantReply,
  parseJsonArguments,
  updateSessionPendingConfirmation,
};
