import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/client/service/client-ticket.service.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadTicketService({
  prisma,
  analyzeSupportAssistant = async () => null,
  resolveNearestBranchForCustomerTicket = async () => null,
  findServiceStaffRecipients = async () => [],
} = {}) {
  return loadModuleWithMocks(servicePath, {
    "@/config/prisma.js": { default: prisma },
    "@/config/cloudinary.js": {
      uploadImage: async () => "https://example.test/image",
      uploadVideo: async () => "https://example.test/video",
    },
    "@/shared/constants/roles.js": {
      ROLES: {
        CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
        TECHNICAL_STAFF: "TECHNICAL_STAFF",
      },
    },
    "@/modules/client/service/client-location.service.js": {
      resolveNearestBranchForCustomerTicket,
    },
    "./client-ticket.constants.js": {
      CUSTOMER_TICKET_SOURCES: {
        CUSTOMER_FORM: "CUSTOMER_FORM",
        AI_ASSISTANT: "AI_ASSISTANT",
        AI_ASSISTANT_FALLBACK: "AI_ASSISTANT_FALLBACK",
      },
      REQUEST_TYPE_VALUES: new Set(["GENERAL", "WARRANTY", "REPAIR"]),
      TECHNICAL_ELIGIBLE_STATUSES: new Set(["DELIVERED"]),
      TECHNICAL_TICKET_TYPES: new Set(["WARRANTY", "REPAIR"]),
    },
    "../support/client-support-assistant.service.js": {
      analyzeSupportAssistant,
      deriveAiSuggestedDepartment: () => null,
    },
    "../client-service-staff.service.js": {
      findServiceStaffRecipients,
    },
  });
}

test("technical ticket requires an order before it accesses persistence", async () => {
  let createCalls = 0;
  const service = await loadTicketService({
    prisma: {
      customerTicket: {
        create: async () => {
          createCalls += 1;
        },
      },
    },
  });

  await assert.rejects(
    () =>
      service.createCustomerTicket(7, {
        type: "WARRANTY",
        subject: "Warranty request",
        message: "The robot stopped working",
        productId: 12,
      }),
    (error) => error?.code === "ORDER_REQUIRED" && error?.status === 400,
  );
  assert.equal(createCalls, 0);
});

test("general ticket infers the nearest branch, persists routing metadata, and notifies service staff", async () => {
  const createCalls = [];
  const notificationCalls = [];
  const service = await loadTicketService({
    prisma: {
      customerTicket: {
        create: async (query) => {
          createCalls.push(toPlain(query));
          return {
            id: 81,
            type: query.data.type,
            subject: query.data.subject,
            customer: { fullName: "Customer" },
          };
        },
      },
      notification: {
        createMany: async (query) => notificationCalls.push(toPlain(query)),
      },
    },
    resolveNearestBranchForCustomerTicket: async () => ({ id: 3 }),
    findServiceStaffRecipients: async () => [{ id: 18 }],
  });

  const ticket = await service.createCustomerTicket(7, {
    type: "GENERAL",
    subject: "Need support",
    message: "Please call me back",
  });

  assert.equal(ticket.id, 81);
  assert.equal(createCalls.length, 1);
  assert.deepEqual(createCalls[0].data.branch, { connect: { id: 3 } });
  assert.equal(createCalls[0].data.source, "CUSTOMER_FORM");
  assert.deepEqual(createCalls[0].data.metadata, {
    currentDepartment: "CUSTOMER_SERVICE_STAFF",
    targetDepartment: "CUSTOMER_SERVICE_STAFF",
    aiSuggestedDepartment: null,
  });
  assert.deepEqual(notificationCalls, [
    {
      data: [
        {
          userId: 18,
          title: "Yêu cầu hỗ trợ #81",
          message: "Customer gửi yêu cầu GENERAL: Need support",
        },
      ],
    },
  ]);
});

test("assistant response-only advice never creates a ticket", async () => {
  let createCalls = 0;
  const service = await loadTicketService({
    prisma: {
      customerTicket: {
        create: async () => {
          createCalls += 1;
        },
      },
    },
    analyzeSupportAssistant: async () => ({
      recommendedAction: "RESPOND_ONLY",
      shouldCreateTicket: false,
      reply: "Please restart the robot first.",
      intent: "GENERAL",
      confidence: 0.9,
      verification: { aiReason: "Known troubleshooting step" },
    }),
  });

  const result = await service.createCustomerTicketWithAssistant(7, {
    message: "My robot is stuck",
  });

  assert.equal(result.createdTicket, null);
  assert.equal(result.reply, "Please restart the robot first.");
  assert.equal(createCalls, 0);
});

test("customers cannot upload evidence for warranty tickets", async () => {
  const service = await loadTicketService({
    prisma: {
      customerTicket: {
        findFirst: async () => ({
          id: 12,
          customerId: 7,
          type: "WARRANTY",
        }),
      },
    },
  });

  await assert.rejects(
    () =>
      service.uploadCustomerTicketAttachments(7, 12, [
        {
          mimetype: "image/png",
          buffer: Buffer.from("image"),
          originalname: "proof.png",
          size: 5,
        },
      ]),
    (error) => error?.code === "WARRANTY_EVIDENCE_READ_ONLY",
  );
});
