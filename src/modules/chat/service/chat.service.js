import prisma from "@/config/prisma.js";

import { detectChatIntent } from "../domain/chat.intent.js";
import {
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
} from "./chat-assistant.service.js";
import {
  authorizeSessionAccess,
  createAssistantMessage,
  createSession,
  deriveSessionTitle,
  listSessionMessages,
  mapStoredMessage,
  resolveSessionByPublicId,
} from "./chat-session.service.js";
import { handleStructuredSupportFlow } from "./chat-support-flow.service.js";

async function sendMessage(user, payload = {}) {
  const message = String(payload.message || "").trim();
  if (!message) {
    throw { status: 400, message: "Chat message is required" };
  }

  const resolvedSession = payload.sessionId
    ? await resolveSessionByPublicId(payload.sessionId)
    : await prisma.chatSession.create({
        data: {
          customerId: user?.id ? Number(user.id) : null,
          locale: "vi-VN",
        },
      });
  const session = await authorizeSessionAccess(resolvedSession, user, payload.sessionAccessToken);

  const pendingConfirmation = getPendingTicketConfirmation(session);
  const userMessage = await prisma.chatMessage.create({
    data: {
      sessionId: session.id,
      role: "USER",
      content: message,
      metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : null,
    },
  });

  let workingSession = session;
  if (!session.title) {
    workingSession = await prisma.chatSession.update({
      where: { id: session.id },
      data: {
        title: deriveSessionTitle(message),
      },
    });
  }

  const recentMessages = await prisma.chatMessage.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: "desc" },
    take: 12,
  });

  const { intent } = detectChatIntent(message);
  let draft;
  let executedTools = [];
  let nextPendingConfirmation = null;

  const structuredDraft = await handleStructuredSupportFlow({ user, session: workingSession, message });
  if (structuredDraft) {
    draft = structuredDraft;
  } else if (pendingConfirmation && isTicketConfirmationMessage(message)) {
    const toolState = createEmptyToolState();
    const toolCall = {
      name: pendingConfirmation.toolName,
      arguments: JSON.stringify({
        ...pendingConfirmation.args,
        confirmedByUser: true,
      }),
    };
    const result = await executeToolCall(toolCall, { user, toolState, currentMessage: message });
    executedTools = [
      {
        callId: null,
        name: toolCall.name,
        arguments: parseJsonArguments(toolCall.arguments),
        result,
      },
    ];
    draft = result?.ok
      ? buildTicketCreatedDraft(result.data, pendingConfirmation)
      : {
          answer:
            result?.error ||
            "Mình chưa thể tạo ticket lúc này. Bạn thử lại sau hoặc chuyển sang tạo ticket thủ công giúp mình nhé.",
          actions: [],
          sources: [],
          escalate: false,
        };
  } else if (pendingConfirmation && isTicketCancellationMessage(message)) {
    draft = buildTicketCancelledDraft();
  } else {
    const orchestrated = await orchestrateAssistantReply({
      message,
      intent,
      authenticated: Boolean(user?.id),
      recentMessages: recentMessages.reverse().map(mapStoredMessage),
      user,
    });
    draft = orchestrated.draft;
    executedTools = orchestrated.executedTools;
    nextPendingConfirmation = orchestrated.pendingConfirmation;
  }

  if (pendingConfirmation || nextPendingConfirmation) {
    workingSession = await updateSessionPendingConfirmation(session.id, nextPendingConfirmation);
  }

  const assistantMessage = await createAssistantMessage(session.id, {
    intent,
    answer: draft.answer,
    actions: draft.actions,
    sources: draft.sources,
    toolCalls: executedTools,
  });

  return {
    session: {
      id: workingSession.publicId,
      title: workingSession.title || deriveSessionTitle(message),
      status: workingSession.status,
      locale: workingSession.locale,
      metadata: workingSession.metadata,
      createdAt: workingSession.createdAt,
      updatedAt: workingSession.updatedAt,
    },
    userMessage: mapStoredMessage(userMessage),
    assistantMessage,
    intent,
  };
}

export { createSession, listSessionMessages, sendMessage };
