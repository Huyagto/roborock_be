import { defineOperation } from "@/shared/contracts/operation.js";
import {
  supportAssistantAnalyzeBodySchema,
  supportAssistantTicketCreateBodySchema,
  supportStorefrontAssistantAnalyzeDataSchema,
  supportStorefrontAssistantTicketCreateDataSchema,
  supportStorefrontAttachmentListDataSchema,
  supportStorefrontTicketCreateDataSchema,
  supportStorefrontTicketDetailDataSchema,
  supportStorefrontTicketListDataSchema,
  supportTicketCreateBodySchema,
  supportTicketIdParamsSchema,
  supportTicketListQuerySchema,
  supportTicketReferenceParamsSchema,
} from "@/modules/support/validation/support-storefront.validation.js";

const commonMetadata = Object.freeze({
  owner: "support",
  audience: "storefront",
  auth: "customer",
  source:
    "src/modules/support/contract/support-storefront.contract.js",
});

function successResponse(data, status = 200) {
  return {
    status,
    envelope: "success",
    data,
  };
}

const supportStorefrontOperations = Object.freeze({
  tickets: Object.freeze({
    list: defineOperation({
      ...commonMetadata,
      auth: "permission:warranty.read_self",
      operationId: "support.storefront.tickets.list",
      method: "get",
      path: "/client/tickets",
      request: { query: supportTicketListQuerySchema },
      response: successResponse(
        supportStorefrontTicketListDataSchema,
      ),
    }),
    attachments: Object.freeze({
      list: defineOperation({
        ...commonMetadata,
        operationId:
          "support.storefront.tickets.attachments.list",
        method: "get",
        path: "/client/tickets/:id/attachments",
        request: { params: supportTicketIdParamsSchema },
        response: successResponse(
          supportStorefrontAttachmentListDataSchema,
        ),
      }),
      upload: defineOperation({
        ...commonMetadata,
        operationId:
          "support.storefront.tickets.attachments.upload",
        method: "post",
        path: "/client/tickets/:id/attachments",
        request: { params: supportTicketIdParamsSchema },
        response: successResponse(
          supportStorefrontAttachmentListDataSchema,
          201,
        ),
      }),
    }),
    getByReference: defineOperation({
      ...commonMetadata,
      auth: "permission:warranty.read_self",
      operationId: "support.storefront.tickets.getByReference",
      method: "get",
      path: "/client/tickets/:reference",
      request: { params: supportTicketReferenceParamsSchema },
      response: successResponse(
        supportStorefrontTicketDetailDataSchema,
      ),
    }),
    create: defineOperation({
      ...commonMetadata,
      operationId: "support.storefront.tickets.create",
      method: "post",
      path: "/client/tickets",
      request: { body: supportTicketCreateBodySchema },
      response: successResponse(
        supportStorefrontTicketCreateDataSchema,
        201,
      ),
    }),
  }),
  assistant: Object.freeze({
    analyze: defineOperation({
      ...commonMetadata,
      operationId: "support.storefront.assistant.analyze",
      method: "post",
      path: "/client/support-assistant/analyze",
      request: { body: supportAssistantAnalyzeBodySchema },
      response: successResponse(
        supportStorefrontAssistantAnalyzeDataSchema,
      ),
    }),
    createTicket: defineOperation({
      ...commonMetadata,
      operationId:
        "support.storefront.assistant.createTicket",
      method: "post",
      path: "/client/support-assistant/tickets",
      request: { body: supportAssistantTicketCreateBodySchema },
      response: successResponse(
        supportStorefrontAssistantTicketCreateDataSchema,
        201,
      ),
    }),
  }),
});

export { supportStorefrontOperations };
