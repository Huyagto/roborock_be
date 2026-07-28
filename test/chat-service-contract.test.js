import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(directory, "../src/modules/chat/service/chat.service.js");

const toPlain = (value) => JSON.parse(JSON.stringify(value));

function createSession(overrides = {}) {
  return {
    id: 41,
    publicId: "chat-session-41",
    customerId: 7,
    title: "Existing support session",
    status: "OPEN",
    locale: "vi-VN",
    metadata: null,
    conversationType: "GENERAL",
    flowStep: null,
    flowState: null,
    flowVersion: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

async function loadChatService({
  session,
  prismaOverrides = {},
  detectIntent = "GENERAL",
  toolOverrides = {},
  openai = null,
}) {
  const prisma = {
    chatSession: {
      create: async () => session,
      findUnique: async () => session,
      update: async () => session,
      updateMany: async () => ({ count: 1 }),
    },
    chatMessage: {
      create: async ({ data }) => ({
        publicId: data.role === "USER" ? "message-user" : "message-assistant",
        role: data.role,
        content: data.content,
        intent: data.intent || null,
        actions: data.actions || [],
        sources: data.sources || [],
        metadata: data.metadata || null,
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      findMany: async () => [],
    },
    afterSalesCase: {
      findFirst: async () => null,
      findMany: async () => [],
    },
    order: {
      findMany: async () => [],
      findFirst: async () => null,
    },
    user: {
      findFirst: async () => null,
    },
    $transaction: async (callback) => callback(prisma),
    ...prismaOverrides,
  };

  const service = await loadModuleWithMocks(servicePath, {
    "node:crypto": {
      default: {
        randomBytes: () => ({ toString: () => "anonymous-token" }),
        createHash: () => ({ update: () => ({ digest: () => "token-hash" }) }),
        timingSafeEqual: () => true,
      },
    },
    "@/config/prisma.js": { default: prisma },
    "@/config/env.js": { default: { CHAT_ASSISTANT_OPENAI_MODEL: "test-model" } },
    "@/shared/services/openai.service.js": { getOpenAIClient: () => openai },
    "@/modules/after-sales/service/after-sales.service.js": {
      createSelf: async () => ({ id: 1, code: "AS-1" }),
    },
    "@/shared/domain/device-code.js": { listDeviceUnits: () => [] },
    "../domain/chat.intent.js": {
      CHAT_INTENTS: {
        ORDER_SUPPORT: "ORDER_SUPPORT",
        PRODUCT_COMPARISON: "PRODUCT_COMPARISON",
        PRODUCT_ADVICE: "PRODUCT_ADVICE",
        WARRANTY_SUPPORT: "WARRANTY_SUPPORT",
        SERVICE_SUPPORT: "SERVICE_SUPPORT",
      },
      detectChatIntent: () => ({ intent: detectIntent }),
    },
    "../domain/chat.prompt.js": { buildChatSystemPrompt: () => "prompt" },
    "../domain/chat.tools.js": {
      searchKnowledgeBase: async () => [],
      getPolicyArticle: async () => null,
      searchProducts: async () => [],
      recommendProducts: async () => ({ profile: null, items: [] }),
      getProductDetail: async () => null,
      compareProducts: async () => [],
      getRecentOrders: async () => [],
      findOrderByCode: async () => null,
      createSupportTicket: async () => null,
      createServiceTicket: async () => null,
      ...toolOverrides,
    },
  });

  return { service, prisma };
}

test("complaint chat advances its persisted flow before returning an assistant reply", async () => {
  const session = createSession({
    conversationType: "COMPLAINT",
    flowStep: "CATEGORY",
    flowState: {},
  });
  const flowUpdates = [];
  const savedMessages = [];
  const { service } = await loadChatService({
    session,
    prismaOverrides: {
      chatSession: {
        findUnique: async () => session,
        update: async () => session,
        updateMany: async (args) => {
          flowUpdates.push(toPlain(args));
          return { count: 1 };
        },
      },
      chatMessage: {
        create: async ({ data }) => {
          savedMessages.push(toPlain(data));
          return {
            publicId: data.role === "USER" ? "message-user" : "message-assistant",
            role: data.role,
            content: data.content,
            intent: data.intent || null,
            actions: data.actions || [],
            sources: data.sources || [],
            metadata: data.metadata || null,
            createdAt: "2026-01-01T00:00:00.000Z",
          };
        },
        findMany: async () => [],
      },
    },
  });

  const result = await service.sendMessage(
    { id: 7 },
    { sessionId: session.publicId, message: "Giao hang cham" },
  );

  assert.equal(flowUpdates.length, 1);
  assert.equal(flowUpdates[0].where.id, session.id);
  assert.equal(flowUpdates[0].where.flowVersion, session.flowVersion);
  assert.equal(flowUpdates[0].data.flowStep, "DESCRIPTION");
  assert.equal(flowUpdates[0].data.flowState.category, "Giao hang cham");
  assert.equal(result.assistantMessage.role, "assistant");
  assert.equal(savedMessages.at(-1).role, "ASSISTANT");
  assert.ok(savedMessages.at(-1).content.length > 0);
});

test("chat sessions reject message listing by a different authenticated customer", async () => {
  const session = createSession({ customerId: 7 });
  let messageQueries = 0;
  const { service } = await loadChatService({
    session,
    prismaOverrides: {
      chatMessage: {
        create: async () => {
          throw new Error("not expected");
        },
        findMany: async () => {
          messageQueries += 1;
          return [];
        },
      },
    },
  });

  await assert.rejects(
    () => service.listSessionMessages({ id: 8 }, session.publicId),
    (error) => error?.status === 403,
  );
  assert.equal(messageQueries, 0);
});

test("chat falls back without OpenAI and persists the generated assistant reply", async () => {
  const session = createSession();
  const savedMessages = [];
  const { service } = await loadChatService({
    session,
    detectIntent: "ORDER_SUPPORT",
    prismaOverrides: {
      chatMessage: {
        create: async ({ data }) => {
          savedMessages.push(toPlain(data));
          return {
            publicId: data.role === "USER" ? "message-user" : "message-assistant",
            role: data.role,
            content: data.content,
            intent: data.intent || null,
            actions: data.actions || [],
            sources: data.sources || [],
            metadata: data.metadata || null,
            createdAt: "2026-01-01T00:00:00.000Z",
          };
        },
        findMany: async () => [],
      },
    },
  });

  const result = await service.sendMessage(
    { id: 7 },
    { sessionId: session.publicId, message: "Toi muon kiem tra don hang" },
  );

  assert.equal(result.intent, "ORDER_SUPPORT");
  assert.equal(result.assistantMessage.role, "assistant");
  assert.ok(result.assistantMessage.actions.length > 0);
  assert.equal(savedMessages.at(-1).intent, "ORDER_SUPPORT");
  assert.ok(savedMessages.at(-1).content.length > 0);
});

test("product advice uses catalog recommendations without depending on OpenAI", async () => {
  const session = createSession();
  const recommendationQueries = [];
  const { service } = await loadChatService({
    session,
    detectIntent: "PRODUCT_ADVICE",
    toolOverrides: {
      recommendProducts: async (query) => {
        recommendationQueries.push(query);
        return {
          profile: { productType: "ROBOT", maxPrice: 10_000_000 },
          items: [{
            id: 19,
            name: "Roborock Q7 Pro Max+",
            priceOnline: "7990000",
            href: "/products/robot-hut-bui/roborock-q7-pro-max-plus",
            recommendationReasons: ["Trong ngân sách tối đa 10.000.000 ₫"],
          }],
        };
      },
    },
  });

  const result = await service.sendMessage(
    { id: 7 },
    { sessionId: session.publicId, message: "Tư vấn robot dưới 10 triệu" },
  );

  assert.deepEqual(recommendationQueries, ["Tư vấn robot dưới 10 triệu"]);
  assert.match(result.assistantMessage.content, /Roborock Q7 Pro Max\+/);
  assert.ok(
    result.assistantMessage.actions.some(
      (action) => action.value === "/products/robot-hut-bui/roborock-q7-pro-max-plus",
    ),
  );
});

test("product advice falls back to grounded catalog data when OpenAI fails", async () => {
  const session = createSession();
  const { service } = await loadChatService({
    session,
    detectIntent: "PRODUCT_ADVICE",
    openai: {
      responses: {
        create: async () => {
          throw new Error("OpenAI unavailable");
        },
      },
    },
    toolOverrides: {
      recommendProducts: async () => ({
        profile: { productType: "ROBOT" },
        items: [{
          id: 20,
          name: "Roborock Qrevo 2 Pro",
          priceOnline: "17990000",
          href: "/products/robot-hut-bui/roborock-qrevo-2-pro",
          recommendationReasons: ["Có tính năng phù hợp nhà có thú cưng"],
        }],
      }),
    },
  });

  const result = await service.sendMessage(
    { id: 7 },
    { sessionId: session.publicId, message: "Tư vấn robot cho nhà có thú cưng" },
  );

  assert.match(result.assistantMessage.content, /Roborock Qrevo 2 Pro/);
  assert.ok(
    result.assistantMessage.actions.some(
      (action) => action.value === "/products/robot-hut-bui/roborock-qrevo-2-pro",
    ),
  );
});

test("ticket confirmation executes the stored tool only after customer confirmation", async () => {
  const session = createSession({
    metadata: {
      pendingTicketConfirmation: {
        toolName: "createSupportTicket",
        args: {
          subject: "Delivery issue",
          message: "The order arrived late.",
          orderId: 19,
          productId: 3,
        },
      },
    },
  });
  const ticketPayloads = [];
  const sessionUpdates = [];
  const { service } = await loadChatService({
    session,
    prismaOverrides: {
      chatSession: {
        findUnique: async () => session,
        update: async (args) => {
          sessionUpdates.push(toPlain(args));
          return { ...session, metadata: args.data.metadata };
        },
        updateMany: async () => ({ count: 1 }),
      },
    },
    toolOverrides: {
      createSupportTicket: async (payload) => {
        ticketPayloads.push(toPlain(payload));
        return { id: 88, code: "CT-88" };
      },
    },
  });

  const result = await service.sendMessage(
    { id: 7 },
    { sessionId: session.publicId, message: "Xac nhan tao ticket" },
  );

  assert.deepEqual(ticketPayloads, [{
    customerId: 7,
    subject: "Delivery issue",
    message: "The order arrived late.",
    orderId: 19,
    productId: 3,
    metadata: { source: "tool-orchestration" },
  }]);
  assert.equal(sessionUpdates.at(-1).data.metadata, null);
  assert.equal(result.assistantMessage.role, "assistant");
  assert.ok(result.assistantMessage.content.length > 0);
});
