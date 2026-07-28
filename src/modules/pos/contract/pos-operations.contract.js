import { defineOperation } from "@/shared/contracts/operation.js";
import {
  posIdParamsSchema,
  posInvoiceDataSchema,
  posInvoiceExportDataSchema,
  posInvoiceExportQuerySchema,
  posOrderCancelBodySchema,
  posOrderDataSchema,
  posOrderListDataSchema,
  posOrderStatusBodySchema,
  posSaleCreateBodySchema,
  posStatusQuerySchema,
} from "@/modules/pos/validation/pos-operations.validation.js";

const common = Object.freeze({
  owner: "pos",
  audience: "operations",
  source: "src/modules/pos/contract/pos-operations.contract.js",
});

const successResponse = (data, status = 200) => ({
  status,
  envelope: "success",
  data,
});

const rawResponse = (data) => ({
  status: 200,
  envelope: "raw",
  data,
});

const posOperations = Object.freeze({
  orders: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "pos.operations.orders.list",
      auth:
        "permissions:pos.sale.read|pos.sale.create|analytics.read|user.read",
      method: "get",
      path: "/workbench/pos-orders",
      request: { query: posStatusQuerySchema },
      response: successResponse(posOrderListDataSchema),
    }),
    updateStatus: defineOperation({
      ...common,
      operationId: "pos.operations.orders.updateStatus",
      auth: "permissions:pos.sale.create|pos.sale.read",
      method: "patch",
      path: "/workbench/pos-orders/:id/status",
      request: {
        params: posIdParamsSchema,
        body: posOrderStatusBodySchema,
      },
      response: successResponse(posOrderDataSchema),
    }),
    cancel: defineOperation({
      ...common,
      operationId: "pos.operations.orders.cancel",
      auth: "permissions:pos.sale.create|pos.sale.read",
      method: "post",
      path: "/workbench/pos-orders/:id/cancel",
      request: {
        params: posIdParamsSchema,
        body: posOrderCancelBodySchema,
      },
      response: successResponse(posOrderDataSchema),
    }),
    invoice: Object.freeze({
      get: defineOperation({
        ...common,
        operationId: "pos.operations.orders.invoice.get",
        auth:
          "permissions:pos.sale.read|pos.sale.create|analytics.read",
        method: "get",
        path: "/workbench/pos-orders/:id/invoice",
        request: { params: posIdParamsSchema },
        response: successResponse(posInvoiceDataSchema),
      }),
      export: defineOperation({
        ...common,
        operationId: "pos.operations.orders.invoice.export",
        auth:
          "permissions:pos.sale.read|pos.sale.create|analytics.read",
        method: "get",
        path: "/workbench/pos-orders/:id/invoice-export",
        request: {
          params: posIdParamsSchema,
          query: posInvoiceExportQuerySchema,
        },
        response: rawResponse(posInvoiceExportDataSchema),
      }),
    }),
  }),
  sales: Object.freeze({
    create: defineOperation({
      ...common,
      operationId: "pos.operations.sales.create",
      auth: "permissions:pos.sale.create",
      method: "post",
      path: "/workbench/pos-sales",
      request: { body: posSaleCreateBodySchema },
      response: successResponse(posOrderDataSchema, 201),
    }),
  }),
});

export { posOperations };
