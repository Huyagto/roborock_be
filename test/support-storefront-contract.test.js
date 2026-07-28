import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { supportStorefrontOperations } from "../src/modules/support/contract/support-storefront.contract.js";
import supportRouter from "../src/modules/support/routes/support-storefront.route.js";
import {
  supportStorefrontAttachmentListDataSchema,
  supportStorefrontTicketCreateDataSchema,
  supportStorefrontTicketListDataSchema,
  supportTicketCreateBodySchema,
  supportTicketListQuerySchema,
} from "../src/modules/support/validation/support-storefront.validation.js";
import * as supportStorefrontService from "../src/modules/support/service/support-storefront.service.js";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const createServicePath = path.join(
  directory,
  "../src/modules/support/service/tickets/support-ticket-create.service.js",
);
const assistantTicketServicePath = path.join(
  directory,
  "../src/modules/support/service/tickets/support-ticket-assistant.service.js",
);
const attachmentServicePath = path.join(
  directory,
  "../src/modules/support/service/tickets/support-ticket-attachment.service.js",
);
const attachmentRepositoryPath = path.join(
  directory,
  "../src/modules/support/repository/support-attachment.repository.js",
);
const controllerPath = path.join(
  directory,
  "../src/modules/support/controller/support-storefront.controller.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function flattenOperations(value, result = []) {
  if (!value || typeof value !== "object") return result;
  if (value.operationId) {
    result.push(value);
    return result;
  }
  Object.values(value).forEach((entry) =>
    flattenOperations(entry, result),
  );
  return result;
}

function listRouterOperations(router) {
  return router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((method) => ({
        method,
        path: layer.route.path,
        handlers: layer.route.stack.length,
      })),
    );
}

test("support contracts preserve all seven customer URLs and stable IDs", () => {
  assert.deepEqual(
    flattenOperations(supportStorefrontOperations).map(
      ({ operationId, owner, audience, auth, method, path }) => ({
        operationId,
        owner,
        audience,
        auth,
        method,
        path,
      }),
    ),
    [
      {
        operationId: "support.storefront.tickets.list",
        owner: "support",
        audience: "storefront",
        auth: "permission:warranty.read_self",
        method: "get",
        path: "/client/tickets",
      },
      {
        operationId:
          "support.storefront.tickets.attachments.list",
        owner: "support",
        audience: "storefront",
        auth: "customer",
        method: "get",
        path: "/client/tickets/:id/attachments",
      },
      {
        operationId:
          "support.storefront.tickets.attachments.upload",
        owner: "support",
        audience: "storefront",
        auth: "customer",
        method: "post",
        path: "/client/tickets/:id/attachments",
      },
      {
        operationId:
          "support.storefront.tickets.getByReference",
        owner: "support",
        audience: "storefront",
        auth: "permission:warranty.read_self",
        method: "get",
        path: "/client/tickets/:reference",
      },
      {
        operationId: "support.storefront.tickets.create",
        owner: "support",
        audience: "storefront",
        auth: "customer",
        method: "post",
        path: "/client/tickets",
      },
      {
        operationId: "support.storefront.assistant.analyze",
        owner: "support",
        audience: "storefront",
        auth: "customer",
        method: "post",
        path: "/client/support-assistant/analyze",
      },
      {
        operationId:
          "support.storefront.assistant.createTicket",
        owner: "support",
        audience: "storefront",
        auth: "customer",
        method: "post",
        path: "/client/support-assistant/tickets",
      },
    ],
  );
});

test("support storefront service exports every controller dependency", () => {
  [
    "analyzeSupportAssistant",
    "createCustomerTicket",
    "createCustomerTicketWithAssistant",
    "getCustomerTicketDetail",
    "listCustomerTicketAttachments",
    "listCustomerTickets",
    "uploadCustomerTicketAttachments",
  ].forEach((method) => {
    assert.equal(
      typeof supportStorefrontService[method],
      "function",
      `${method} must be exported by the support storefront service`,
    );
  });
});

test("support router keeps legacy route and middleware order", () => {
  assert.deepEqual(listRouterOperations(supportRouter), [
    {
      method: "get",
      path: "/client/tickets",
      handlers: 4,
    },
    {
      method: "get",
      path: "/client/tickets/:id/attachments",
      handlers: 2,
    },
    {
      method: "post",
      path: "/client/tickets/:id/attachments",
      handlers: 5,
    },
    {
      method: "get",
      path: "/client/tickets/:reference",
      handlers: 3,
    },
    {
      method: "post",
      path: "/client/support-assistant/analyze",
      handlers: 3,
    },
    {
      method: "post",
      path: "/client/support-assistant/tickets",
      handlers: 3,
    },
    {
      method: "post",
      path: "/client/tickets",
      handlers: 3,
    },
  ]);
});

test("support wire schemas coerce requests and tolerate response extras", () => {
  const query = supportTicketListQuerySchema.parse({
    page: "2",
    limit: "10",
    tab: "support",
  });
  const body = supportTicketCreateBodySchema.parse({
    orderId: "15",
    type: "ORDER_SUPPORT",
    subject: "Need order support",
    message: "Please check my order",
  });
  const created = supportStorefrontTicketCreateDataSchema.parse({
    id: 81,
    type: "GENERAL",
    status: "OPEN",
    subject: "Need support",
    message: "Please call me",
    createdAt: "2026-07-29T00:00:00.000Z",
    updatedAt: "2026-07-29T00:00:00.000Z",
    legacyField: true,
  });
  const list = supportStorefrontTicketListDataSchema.parse({
    items: [{
      id: 81,
      reference: "ticket-81",
      recordSource: "CUSTOMER_TICKET",
      subject: "Need support",
      message: "Please call me",
      status: "OPEN",
      createdAt: "2026-07-29T00:00:00.000Z",
    }],
    pagination: {
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    },
    counts: { support: 1, warranty: 0 },
  });
  const attachments =
    supportStorefrontAttachmentListDataSchema.parse([{
      id: 9,
      fileName: "proof.png",
      mediaType: "IMAGE",
      mimeType: "image/png",
      sizeBytes: 5,
      cloudinaryUrl: "https://example.test/proof.png",
      publicPath: "https://example.test/proof.png",
      createdAt: "2026-07-29T00:00:00.000Z",
    }]);

  assert.deepEqual(query, {
    page: 2,
    limit: 10,
    tab: "support",
  });
  assert.equal(body.orderId, 15);
  assert.equal(created.legacyField, true);
  assert.equal(list.items[0].reference, "ticket-81");
  assert.equal(attachments[0].id, 9);
});

test("support ticket creation keeps routing metadata and notification boundary", async () => {
  const repositoryCalls = [];
  const service = await loadModuleWithMocks(createServicePath, {
    "../../ports/support-integrations.ports.js": {
      supportIntegrations: {
        resolveNearestBranchForCustomerTicket: async () => ({
          id: 3,
        }),
      },
    },
    "../../repository/support-ticket.repository.js": {
      createCustomerTicketRecord: async (data, options) => {
        repositoryCalls.push(["create", data, options]);
        return {
          id: 81,
          type: data.type,
          subject: data.subject,
          customer: { fullName: "Customer" },
        };
      },
      findCustomerOrderForTicket: async () => null,
      findProductForTicket: async () => null,
      notifyServiceStaffForTicket: async (...args) =>
        repositoryCalls.push(["notify", ...args]),
    },
    "../support-assistant.service.js": {
      deriveAiSuggestedDepartment: () => null,
    },
    "@/shared/constants/roles.js": {
      ROLES: {
        CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
        TECHNICAL_STAFF: "TECHNICAL_STAFF",
      },
    },
  });

  const ticket = await service.createCustomerTicket(7, {
    type: "GENERAL",
    subject: "Need support",
    message: "Please call me back",
  });

  assert.equal(ticket.id, 81);
  assert.deepEqual(
    toPlain(repositoryCalls[0][1].branch),
    { connect: { id: 3 } },
  );
  assert.equal(repositoryCalls[0][1].source, "CUSTOMER_FORM");
  assert.deepEqual(
    toPlain(repositoryCalls[0][1].metadata),
    {
      currentDepartment: "CUSTOMER_SERVICE_STAFF",
      targetDepartment: "CUSTOMER_SERVICE_STAFF",
      aiSuggestedDepartment: null,
    },
  );
  assert.equal(repositoryCalls[1][0], "notify");
  assert.equal(repositoryCalls[1][1].id, 81);
  assert.equal(repositoryCalls[1][2], 3);
});

test("technical support rejects missing order before persistence", async () => {
  let createCalls = 0;
  const service = await loadModuleWithMocks(createServicePath, {
    "../../ports/support-integrations.ports.js": {
      supportIntegrations: {
        resolveNearestBranchForCustomerTicket: async () => null,
      },
    },
    "../../repository/support-ticket.repository.js": {
      createCustomerTicketRecord: async () => {
        createCalls += 1;
      },
      findCustomerOrderForTicket: async () => null,
      findProductForTicket: async () => null,
      notifyServiceStaffForTicket: async () => undefined,
    },
    "../support-assistant.service.js": {
      deriveAiSuggestedDepartment: () => null,
    },
    "@/shared/constants/roles.js": {
      ROLES: {
        CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
        TECHNICAL_STAFF: "TECHNICAL_STAFF",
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
    (error) =>
      error?.code === "ORDER_REQUIRED" && error?.status === 400,
  );
  assert.equal(createCalls, 0);
});

test("assistant response-only advice never creates a ticket", async () => {
  let createCalls = 0;
  const service = await loadModuleWithMocks(
    assistantTicketServicePath,
    {
      "../support-assistant.service.js": {
        analyzeSupportAssistant: async () => ({
          recommendedAction: "RESPOND_ONLY",
          shouldCreateTicket: false,
          reply: "Please restart the robot first.",
          intent: "GENERAL",
          confidence: 0.9,
          verification: {
            aiReason: "Known troubleshooting step",
          },
        }),
      },
      "./support-ticket-create.service.js": {
        createCustomerTicketRecord: async () => {
          createCalls += 1;
        },
      },
    },
  );

  const result =
    await service.createCustomerTicketWithAssistant(7, {
      message: "My robot is stuck",
    });

  assert.equal(result.createdTicket, null);
  assert.equal(result.reply, "Please restart the robot first.");
  assert.equal(createCalls, 0);
});

test("customer warranty attachments stay read-only", async () => {
  let createCalls = 0;
  const service = await loadModuleWithMocks(attachmentServicePath, {
    "../../ports/support-integrations.ports.js": {
      supportIntegrations: {
        uploadImage: async () => "image",
        uploadVideo: async () => "video",
      },
    },
    "../../repository/support-attachment.repository.js": {
      createTicketMediaAsset: async () => {
        createCalls += 1;
      },
      findScopedCustomerTicket: async () => ({
        id: 12,
        customerId: 7,
        type: "WARRANTY",
      }),
      listTicketMediaAssets: async () => [],
    },
  });

  await assert.rejects(
    () =>
      service.uploadCustomerTicketAttachments(7, 12, [{
        mimetype: "image/png",
        buffer: Buffer.from("image"),
        originalname: "proof.png",
        size: 5,
      }]),
    (error) =>
      error?.code === "WARRANTY_EVIDENCE_READ_ONLY",
  );
  assert.equal(createCalls, 0);
});

test("attachment repository scopes every lookup to the customer", async () => {
  const calls = [];
  const repository = await loadModuleWithMocks(
    attachmentRepositoryPath,
    {
      "@/config/prisma.js": {
        default: {
          customerTicket: {
            findFirst: async (query) => {
              calls.push(query);
              return null;
            },
          },
        },
      },
    },
  );

  await repository.findScopedCustomerTicket({
    customerId: 7,
    ticketId: 12,
  });
  assert.deepEqual(toPlain(calls[0].where), {
    id: 12,
    customerId: 7,
  });
});

test("support controller keeps all seven response messages and statuses", async () => {
  const calls = [];
  const responses = [];
  const service = {
    analyzeSupportAssistant: async (...args) => {
      calls.push(["analyze", ...args]);
      return { reply: "ok" };
    },
    createCustomerTicket: async (...args) => {
      calls.push(["create", ...args]);
      return { id: 1 };
    },
    createCustomerTicketWithAssistant: async (...args) => {
      calls.push(["assistantCreate", ...args]);
      return { createdTicket: { id: 2 } };
    },
    getCustomerTicketDetail: async (...args) => {
      calls.push(["detail", ...args]);
      return { id: 3 };
    },
    listCustomerTicketAttachments: async (...args) => {
      calls.push(["attachments", ...args]);
      return [];
    },
    listCustomerTickets: async (...args) => {
      calls.push(["list", ...args]);
      return { items: [] };
    },
    uploadCustomerTicketAttachments: async (...args) => {
      calls.push(["upload", ...args]);
      return [{ id: 4 }];
    },
  };
  const controller = await loadModuleWithMocks(controllerPath, {
    "@/modules/support/service/support-storefront.service.js":
      service,
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responses.push({ status, message, data });
        return data;
      },
    },
  });
  const next = () => undefined;
  const res = {};

  await controller.createCustomerTicket(
    { user: { id: 7 }, validated: { subject: "x" } },
    res,
    next,
  );
  await controller.analyzeSupportAssistant(
    { user: { id: 7 }, validated: { message: "hello" } },
    res,
    next,
  );
  await controller.createCustomerTicketWithAssistant(
    { user: { id: 7 }, validated: { message: "hello" } },
    res,
    next,
  );
  await controller.listCustomerTickets(
    { user: { id: 7 }, validated: { page: 1 } },
    res,
    next,
  );
  await controller.getCustomerTicketDetail(
    { user: { id: 7 }, params: { reference: "ticket-3" } },
    res,
    next,
  );
  await controller.listCustomerTicketAttachments(
    { user: { id: 7 }, params: { id: "3" } },
    res,
    next,
  );
  await controller.uploadCustomerTicketAttachments(
    {
      user: { id: 7 },
      params: { id: "3" },
      files: [{ originalname: "proof.png" }],
    },
    res,
    next,
  );

  assert.deepEqual(
    responses.map(({ status, message }) => ({
      status,
      message,
    })),
    [
      {
        status: 201,
        message: "Customer ticket created successfully",
      },
      {
        status: 200,
        message: "Support assistant analyzed successfully",
      },
      {
        status: 201,
        message:
          "Customer ticket created with assistant successfully",
      },
      {
        status: 200,
        message: "Customer tickets retrieved successfully",
      },
      {
        status: 200,
        message: "Customer ticket retrieved successfully",
      },
      {
        status: 200,
        message:
          "Customer ticket attachments retrieved successfully",
      },
      {
        status: 201,
        message:
          "Customer ticket attachments uploaded successfully",
      },
    ],
  );
  assert.equal(calls.length, 7);
});
