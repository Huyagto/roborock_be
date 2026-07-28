import { defineOperation } from "@/shared/contracts/operation.js";
import {
  transferCreateBodySchema,
  transferDetailDataSchema,
  transferDiscrepancyDataSchema,
  transferDiscrepancyParamsSchema,
  transferDiscrepancyResolutionBodySchema,
  transferIdParamsSchema,
  transferReceiverAssignmentBodySchema,
  transferReceiverOptionsDataSchema,
  transfersListDataSchema,
  transferStatusBodySchema,
  transferStatusFilterSchema,
} from "@/modules/transfers/validation/transfers-operations.validation.js";

const commonMetadata = Object.freeze({
  owner: "transfers",
  audience: "operations",
  source:
    "src/modules/transfers/contract/transfers-operations.contract.js",
});

function successResponse(data, status = 200) {
  return { status, envelope: "success", data };
}

const transfersOperations = Object.freeze({
  list: defineOperation({
    ...commonMetadata,
    operationId: "transfers.operations.list",
    auth: "permission:inventory.read",
    method: "get",
    path: "/workbench/transfers",
    request: { query: transferStatusFilterSchema },
    response: successResponse(transfersListDataSchema),
  }),
  getById: defineOperation({
    ...commonMetadata,
    operationId: "transfers.operations.getById",
    auth: "permissions:inventory.read|transfer.read",
    method: "get",
    path: "/workbench/transfers/:id",
    request: { params: transferIdParamsSchema },
    response: successResponse(transferDetailDataSchema),
  }),
  receiverOptions: Object.freeze({
    list: defineOperation({
      ...commonMetadata,
      operationId:
        "transfers.operations.receiverOptions.list",
      auth: "permission:workflow.approve",
      method: "get",
      path: "/workbench/transfers/:id/receiver-options",
      request: { params: transferIdParamsSchema },
      response: successResponse(
        transferReceiverOptionsDataSchema,
      ),
    }),
  }),
  receiver: Object.freeze({
    assign: defineOperation({
      ...commonMetadata,
      operationId: "transfers.operations.receiver.assign",
      auth: "permission:workflow.approve",
      method: "patch",
      path: "/workbench/transfers/:id/assign-receiver",
      request: {
        params: transferIdParamsSchema,
        body: transferReceiverAssignmentBodySchema,
      },
      response: successResponse(transferDetailDataSchema),
    }),
  }),
  create: defineOperation({
    ...commonMetadata,
    operationId: "transfers.operations.create",
    auth:
      "permissions:inventory.outbound.create|workflow.approve",
    method: "post",
    path: "/workbench/transfers",
    request: { body: transferCreateBodySchema },
    response: successResponse(transferDetailDataSchema, 201),
  }),
  updateStatus: defineOperation({
    ...commonMetadata,
    operationId: "transfers.operations.updateStatus",
    auth: "permissions:workflow.approve|transfer.update",
    method: "patch",
    path: "/workbench/transfers/:id/status",
    request: {
      params: transferIdParamsSchema,
      body: transferStatusBodySchema,
    },
    response: successResponse(transferDetailDataSchema),
  }),
  discrepancies: Object.freeze({
    resolve: defineOperation({
      ...commonMetadata,
      operationId:
        "transfers.operations.discrepancies.resolve",
      auth: "permission:workflow.approve",
      method: "post",
      path:
        "/workbench/transfers/:id/discrepancies/:discrepancyId/resolve",
      request: {
        params: transferDiscrepancyParamsSchema,
        body: transferDiscrepancyResolutionBodySchema,
      },
      response: successResponse(transferDiscrepancyDataSchema),
    }),
  }),
});

export { transfersOperations };
