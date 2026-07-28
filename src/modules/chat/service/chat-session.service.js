import crypto from "node:crypto";
import prisma from "@/config/prisma.js";

function mapStoredMessage(message) {
  return {
    id: message.publicId,
    role: String(message.role || "").toLowerCase(),
    content: message.content,
    intent: message.intent || null,
    actions: Array.isArray(message.actions) ? message.actions : [],
    sources: Array.isArray(message.sources) ? message.sources : [],
    metadata: message.metadata || null,
    createdAt: message.createdAt,
  };
}

function getSessionMetadata(session) {
  return session?.metadata && typeof session.metadata === "object" && !Array.isArray(session.metadata)
    ? { ...session.metadata }
    : {};
}

function deriveSessionTitle(message) {
  const normalized = String(message || "").replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  return normalized.length > 80 ? `${normalized.slice(0, 77).trim()}...` : normalized;
}

async function createSession(user, payload = {}) {
  const anonymousAccessToken = user?.id ? null : crypto.randomBytes(32).toString("base64url");
  const session = await prisma.chatSession.create({
    data: {
      customerId: user?.id ? Number(user.id) : null,
      title: payload.title ? String(payload.title).trim().slice(0, 200) : null,
      locale: payload.locale ? String(payload.locale).trim().slice(0, 20) : "vi-VN",
      metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : null,
      conversationType: payload.conversationType || "GENERAL",
      flowStep: payload.conversationType === "COMPLAINT" ? "CATEGORY" : payload.conversationType === "WARRANTY" ? "ORDER" : null,
      flowState: payload.conversationType && payload.conversationType !== "GENERAL" ? {} : null,
      anonymousTokenHash: anonymousAccessToken ? hashSessionAccessToken(anonymousAccessToken) : null,
    },
  });

  return {
    id: session.publicId,
    title: session.title,
    status: session.status,
    locale: session.locale,
    metadata: session.metadata,
    createdAt: session.createdAt,
    sessionAccessToken: anonymousAccessToken,
  };
}

async function resolveSessionByPublicId(publicId) {
  const session = await prisma.chatSession.findUnique({
    where: { publicId: String(publicId || "") },
  });

  if (!session) {
    throw { status: 404, message: "Chat session not found" };
  }

  return session;
}

function hashSessionAccessToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function sessionTokenMatches(session, token) {
  if (!session.anonymousTokenHash || !token) return false;
  const expected = Buffer.from(session.anonymousTokenHash, "hex");
  const actual = Buffer.from(hashSessionAccessToken(token), "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

async function authorizeSessionAccess(session, user, sessionAccessToken) {
  if (!session) {
    throw { status: 404, message: "Chat session not found" };
  }

  if (!session.customerId) {
    if (!sessionTokenMatches(session, sessionAccessToken)) {
      throw { status: 403, code: "CHAT_SESSION_TOKEN_INVALID", message: "Chat session access token is invalid" };
    }
    if (user?.id) {
      const claimed = await prisma.chatSession.updateMany({
        where: { id: session.id, customerId: null, anonymousTokenHash: session.anonymousTokenHash },
        data: { customerId: Number(user.id), anonymousTokenHash: null },
      });
      if (claimed.count !== 1) throw { status: 409, code: "CHAT_SESSION_ALREADY_CLAIMED", message: "Chat session was already claimed" };
      return { ...session, customerId: Number(user.id), anonymousTokenHash: null };
    }
    return session;
  }

  if (!user?.id || Number(user.id) !== Number(session.customerId)) {
    throw { status: 403, message: "You do not have access to this chat session" };
  }
  return session;
}

async function listSessionMessages(user, sessionPublicId, sessionAccessToken) {
  const resolved = await resolveSessionByPublicId(sessionPublicId);
  const session = await authorizeSessionAccess(resolved, user, sessionAccessToken);
  const messages = await prisma.chatMessage.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: "asc" },
  });

  return {
    session: {
      id: session.publicId,
      title: session.title,
      status: session.status,
      locale: session.locale,
      metadata: session.metadata,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    },
    messages: messages.map(mapStoredMessage),
  };
}

async function createAssistantMessage(sessionId, { intent, answer, actions, sources, toolCalls }) {
  const saved = await prisma.chatMessage.create({
    data: {
      sessionId: Number(sessionId),
      role: "ASSISTANT",
      content: answer,
      intent,
      actions,
      sources,
      toolCalls,
    },
  });

  return mapStoredMessage(saved);
}

export {
  authorizeSessionAccess,
  createAssistantMessage,
  createSession,
  deriveSessionTitle,
  getSessionMetadata,
  listSessionMessages,
  mapStoredMessage,
  resolveSessionByPublicId,
};

