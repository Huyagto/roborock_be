import { defineOperation } from "@/shared/contracts/operation.js";
import {
  procurementApprovalHistoryDataSchema,
  procurementApprovalHistoryQuerySchema,
  procurementCreateBodySchema,
  procurementIdParamsSchema,
  procurementInternalTransferBodySchema,
  procurementInternalTransferDataSchema,
  procurementListDataSchema,
  procurementRecordDataSchema,
  procurementSourcingOptionsDataSchema,
  procurementStatusBodySchema,
  procurementStatusQuerySchema,
} from "@/modules/procurement/validation/procurement-operations.validation.js";

const common = Object.freeze({
  owner: "procurement",
  audience: "operations",
  source:
    "src/modules/procurement/contract/procurement-operations.contract.js",
});
const response = (data, status = 200) => ({
  status,
  envelope: "success",
  data,
});

const procurementOperations = Object.freeze({
  requests: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "procurement.operations.requests.list",
      auth:
        "permissions:inventory.read|inventory.inbound.create|workflow.approve",
      method: "get",
      path: "/workbench/procurement-requests",
      request: { query: procurementStatusQuerySchema },
      response: response(procurementListDataSchema),
    }),
    getById: defineOperation({
      ...common,
      operationId: "procurement.operations.requests.getById",
      auth:
        "permissions:procurement.read|inventory.read|workflow.approve",
      method: "get",
      path: "/workbench/procurement-requests/:id",
      request: { params: procurementIdParamsSchema },
      response: response(procurementRecordDataSchema),
    }),
    create: defineOperation({
      ...common,
      operationId: "procurement.operations.requests.create",
      auth:
        "permissions:inventory.inbound.create|inventory.outbound.create|workflow.approve",
      method: "post",
      path: "/workbench/procurement-requests",
      request: { body: procurementCreateBodySchema },
      response: response(procurementRecordDataSchema, 201),
    }),
    updateStatus: defineOperation({
      ...common,
      operationId:
        "procurement.operations.requests.updateStatus",
      auth:
        "permissions:workflow.approve|inventory.inbound.create",
      method: "patch",
      path: "/workbench/procurement-requests/:id/status",
      request: {
        params: procurementIdParamsSchema,
        body: procurementStatusBodySchema,
      },
      response: response(procurementRecordDataSchema),
    }),
    sourceOptions: defineOperation({
      ...common,
      operationId:
        "procurement.operations.requests.sourceOptions.list",
      auth: "permissions:workflow.approve",
      method: "get",
      path:
        "/workbench/procurement-requests/:id/source-options",
      request: { params: procurementIdParamsSchema },
      response: response(procurementSourcingOptionsDataSchema),
    }),
    createInternalTransfer: defineOperation({
      ...common,
      operationId:
        "procurement.operations.requests.internalTransfer.create",
      auth: "permissions:workflow.approve",
      method: "post",
      path:
        "/workbench/procurement-requests/:id/internal-transfer",
      request: {
        params: procurementIdParamsSchema,
        body: procurementInternalTransferBodySchema,
      },
      response: response(procurementInternalTransferDataSchema, 201),
    }),
  }),
  approvalHistory: Object.freeze({
    list: defineOperation({
      ...common,
      operationId:
        "procurement.operations.approvalHistory.list",
      auth:
        "permissions:procurement.read|workflow.approve|analytics.read",
      method: "get",
      path: "/workbench/approval-history/procurement",
      request: {
        query: procurementApprovalHistoryQuerySchema,
      },
      response: response(procurementApprovalHistoryDataSchema),
    }),
  }),
});

export { procurementOperations };
