import { defineOperation } from "@/shared/contracts/operation.js";
import {
  inventoryAllocationActionBodySchema,
  inventoryDiscrepancyReportBodySchema,
  inventoryDiscrepancyReviewBodySchema,
  inventoryEvidenceUploadDataSchema,
  inventoryFaultyCreateBodySchema,
  inventoryFaultyEscalationBodySchema,
  inventoryFaultyStatusBodySchema,
  inventoryHistoryQuerySchema,
  inventoryIdParamsSchema,
  inventoryImportReceiptsDataSchema,
  inventoryListDataSchema,
  inventoryLowStockQuerySchema,
  inventoryPickCompleteBodySchema,
  inventoryPickParamsSchema,
  inventoryPickRejectionBodySchema,
  inventoryRecordDataSchema,
  inventoryStatusQuerySchema,
  inventoryStockQuerySchema,
  inventoryStocktakingCreateBodySchema,
  inventoryStocktakingItemsDataSchema,
  inventoryStocktakingItemsQuerySchema,
  inventoryStocktakingItemsSaveBodySchema,
  inventoryStocktakingItemsSaveDataSchema,
  inventoryStocktakingStatusBodySchema,
} from "@/modules/inventory/validation/inventory-operations.validation.js";

const common = Object.freeze({
  owner: "inventory",
  audience: "operations",
  source:
    "src/modules/inventory/contract/inventory-operations.contract.js",
});
const response = (data, status = 200) => ({
  status,
  envelope: "success",
  data,
});

const inventoryOperations = Object.freeze({
  evidence: Object.freeze({
    uploadImage: defineOperation({
      ...common,
      operationId: "inventory.operations.evidence.uploadImage",
      auth:
        "permissions:inventory.outbound.create|inventory.inbound.create|transfer.update|goods_receipt.count|goods_receipt.qc|goods_receipt.post",
      method: "post",
      path: "/workbench/inventory-evidence/image",
      response: response(inventoryEvidenceUploadDataSchema, 201),
    }),
  }),
  warehouses: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "inventory.operations.warehouses.list",
      auth: "permissions:inventory.read|stocktake.read",
      method: "get",
      path: "/workbench/warehouses",
      response: response(inventoryListDataSchema),
    }),
  }),
  stock: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "inventory.operations.stock.list",
      auth: "permissions:inventory.read|pos.sale.create",
      method: "get",
      path: "/workbench/inventory",
      request: { query: inventoryStockQuerySchema },
      response: response(inventoryListDataSchema),
    }),
  }),
  stockHistory: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "inventory.operations.stockHistory.list",
      auth:
        "permissions:inventory.read|inventory.outbound.create|inventory.inbound.create",
      method: "get",
      path: "/workbench/inventory-history",
      request: { query: inventoryHistoryQuerySchema },
      response: response(inventoryListDataSchema),
    }),
  }),
  alerts: Object.freeze({
    lowStock: Object.freeze({
      list: defineOperation({
        ...common,
        operationId:
          "inventory.operations.alerts.lowStock.list",
        auth: "permissions:inventory.read|analytics.read",
        method: "get",
        path: "/workbench/inventory-alerts/low-stock",
        request: { query: inventoryLowStockQuerySchema },
        response: response(inventoryListDataSchema),
      }),
    }),
  }),
  allocations: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "inventory.operations.allocations.list",
      auth: "permission:inventory.read",
      method: "get",
      path: "/workbench/inventory-allocations",
      request: { query: inventoryStatusQuerySchema },
      response: response(inventoryListDataSchema),
    }),
    act: defineOperation({
      ...common,
      operationId: "inventory.operations.allocations.act",
      auth: "permission:transfer.update",
      method: "post",
      path: "/workbench/inventory-allocations/:id/action",
      request: {
        params: inventoryIdParamsSchema,
        body: inventoryAllocationActionBodySchema,
      },
      response: response(inventoryRecordDataSchema),
    }),
  }),
  importReceipts: Object.freeze({
    list: defineOperation({
      ...common,
      operationId:
        "inventory.operations.importReceipts.list",
      auth:
        "permissions:inventory.inbound.create|workflow.approve",
      method: "get",
      path: "/workbench/import-receipts",
      response: response(inventoryImportReceiptsDataSchema),
    }),
  }),
  stocktakings: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "inventory.operations.stocktakings.list",
      auth: "permissions:stocktake.read|workflow.approve",
      method: "get",
      path: "/workbench/stocktakings",
      request: { query: inventoryStatusQuerySchema },
      response: response(inventoryListDataSchema),
    }),
    create: defineOperation({
      ...common,
      operationId:
        "inventory.operations.stocktakings.create",
      auth: "permission:stocktake.create",
      method: "post",
      path: "/workbench/stocktakings",
      request: { body: inventoryStocktakingCreateBodySchema },
      response: response(inventoryRecordDataSchema, 201),
    }),
    detail: defineOperation({
      ...common,
      operationId: "inventory.operations.stocktakings.detail",
      auth: "permissions:stocktake.read|workflow.approve",
      method: "get",
      path: "/workbench/stocktakings/:id",
      request: { params: inventoryIdParamsSchema },
      response: response(inventoryRecordDataSchema),
    }),
    items: Object.freeze({
      list: defineOperation({
        ...common,
        operationId: "inventory.operations.stocktakings.items.list",
        auth: "permissions:stocktake.read|workflow.approve",
        method: "get",
        path: "/workbench/stocktakings/:id/items",
        request: {
          params: inventoryIdParamsSchema,
          query: inventoryStocktakingItemsQuerySchema,
        },
        response: response(inventoryStocktakingItemsDataSchema),
      }),
      save: defineOperation({
        ...common,
        operationId: "inventory.operations.stocktakings.items.save",
        auth: "permissions:stocktake.create|stocktake.update",
        method: "patch",
        path: "/workbench/stocktakings/:id/items",
        request: {
          params: inventoryIdParamsSchema,
          body: inventoryStocktakingItemsSaveBodySchema,
        },
        response: response(inventoryStocktakingItemsSaveDataSchema),
      }),
    }),
    updateStatus: defineOperation({
      ...common,
      operationId:
        "inventory.operations.stocktakings.updateStatus",
      auth: "permissions:stocktake.create|stocktake.update",
      method: "patch",
      path: "/workbench/stocktakings/:id/status",
      request: {
        params: inventoryIdParamsSchema,
        body: inventoryStocktakingStatusBodySchema,
      },
      response: response(inventoryRecordDataSchema),
    }),
  }),
  faultyProducts: Object.freeze({
    list: defineOperation({
      ...common,
      operationId:
        "inventory.operations.faultyProducts.list",
      auth: "permissions:repair.read|workflow.approve",
      method: "get",
      path: "/workbench/faulty-products",
      request: { query: inventoryStatusQuerySchema },
      response: response(inventoryListDataSchema),
    }),
    create: defineOperation({
      ...common,
      operationId:
        "inventory.operations.faultyProducts.create",
      auth: "permission:repair.create",
      method: "post",
      path: "/workbench/faulty-products",
      request: { body: inventoryFaultyCreateBodySchema },
      response: response(inventoryRecordDataSchema, 201),
    }),
    updateStatus: defineOperation({
      ...common,
      operationId:
        "inventory.operations.faultyProducts.updateStatus",
      auth:
        "permissions:repair.update|workflow.approve|after_sales.receive",
      method: "patch",
      path: "/workbench/faulty-products/:id/status",
      request: {
        params: inventoryIdParamsSchema,
        body: inventoryFaultyStatusBodySchema,
      },
      response: response(inventoryRecordDataSchema),
    }),
    escalate: defineOperation({
      ...common,
      operationId:
        "inventory.operations.faultyProducts.escalate",
      auth: "permission:workflow.approve",
      method: "post",
      path: "/workbench/faulty-products/escalations",
      request: { body: inventoryFaultyEscalationBodySchema },
      response: response(inventoryRecordDataSchema),
    }),
  }),
  stocktakingDiscrepancies: Object.freeze({
    list: defineOperation({
      ...common,
      operationId:
        "inventory.operations.stocktakingDiscrepancies.list",
      auth:
        "permissions:stocktake.read|analytics.read|workflow.approve",
      method: "get",
      path: "/workbench/stocktaking-discrepancies",
      response: response(inventoryListDataSchema),
    }),
    report: defineOperation({
      ...common,
      operationId:
        "inventory.operations.stocktakingDiscrepancies.report",
      auth: "permissions:stocktake.create|stocktake.update",
      method: "post",
      path: "/workbench/stocktakings/:id/discrepancy-report",
      request: {
        params: inventoryIdParamsSchema,
        body: inventoryDiscrepancyReportBodySchema,
      },
      response: response(inventoryRecordDataSchema),
    }),
    review: defineOperation({
      ...common,
      operationId:
        "inventory.operations.stocktakingDiscrepancies.review",
      auth: "permission:workflow.approve",
      method: "patch",
      path: "/workbench/stocktakings/:id/discrepancy-review",
      request: {
        params: inventoryIdParamsSchema,
        body: inventoryDiscrepancyReviewBodySchema,
      },
      response: response(inventoryRecordDataSchema),
    }),
  }),
  pickRequests: Object.freeze({
    list: defineOperation({
      ...common,
      operationId:
        "inventory.operations.pickRequests.list",
      auth:
        "permissions:inventory.read|inventory.outbound.create",
      method: "get",
      path: "/workbench/warehouse-pick-requests",
      response: response(inventoryListDataSchema),
    }),
    complete: defineOperation({
      ...common,
      operationId:
        "inventory.operations.pickRequests.complete",
      auth: "permission:inventory.outbound.create",
      method: "patch",
      path:
        "/workbench/warehouse-pick-requests/:type/:id/complete",
      request: {
        params: inventoryPickParamsSchema,
        body: inventoryPickCompleteBodySchema,
      },
      response: response(inventoryRecordDataSchema),
    }),
    reject: defineOperation({
      ...common,
      operationId:
        "inventory.operations.pickRequests.reject",
      auth: "permission:inventory.outbound.create",
      method: "patch",
      path:
        "/workbench/warehouse-pick-requests/:type/:id/reject",
      request: {
        params: inventoryPickParamsSchema,
        body: inventoryPickRejectionBodySchema,
      },
      response: response(inventoryRecordDataSchema),
    }),
  }),
});

export { inventoryOperations };
