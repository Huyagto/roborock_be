import { defineOperation } from "@/shared/contracts/operation.js";
import {
  customerCareCustomerCreateBodySchema,
  customerCareCustomerDataSchema,
  customerCareCustomerListDataSchema,
  customerCareCustomerQuerySchema,
  customerCareCustomerUpdateBodySchema,
  customerCareHistoryDataSchema,
  customerCareIdParamsSchema,
  customerCareOnlineOrderDataSchema,
  customerCareOnlineOrderDetailsBodySchema,
  customerCareOnlineOrderListDataSchema,
  customerCareOnlineOrderStatusBodySchema,
  customerCareStatusQuerySchema,
  customerCareTicketCreateBodySchema,
  customerCareTicketDataSchema,
  customerCareTicketListDataSchema,
  customerCareTicketStatusBodySchema,
} from "@/modules/customer-care/validation/customer-care-operations.validation.js";

const common = Object.freeze({
  owner: "customer-care",
  audience: "operations",
  source:
    "src/modules/customer-care/contract/customer-care-operations.contract.js",
});

const response = (data, status = 200) => ({
  status,
  envelope: "success",
  data,
});

const customerCareOperations = Object.freeze({
  onlineOrders: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "customerCare.operations.onlineOrders.list",
      auth: "permissions:online_order.read|analytics.read",
      method: "get",
      path: "/workbench/online-orders",
      request: { query: customerCareStatusQuerySchema },
      response: response(customerCareOnlineOrderListDataSchema),
    }),
    updateStatus: defineOperation({
      ...common,
      operationId:
        "customerCare.operations.onlineOrders.updateStatus",
      auth: "permission:online_order.update",
      method: "patch",
      path: "/workbench/online-orders/:id/status",
      request: {
        params: customerCareIdParamsSchema,
        body: customerCareOnlineOrderStatusBodySchema,
      },
      response: response(customerCareOnlineOrderDataSchema),
    }),
    updateDetails: defineOperation({
      ...common,
      operationId:
        "customerCare.operations.onlineOrders.updateDetails",
      auth: "permission:online_order.update",
      method: "patch",
      path: "/workbench/online-orders/:id/details",
      request: {
        params: customerCareIdParamsSchema,
        body: customerCareOnlineOrderDetailsBodySchema,
      },
      response: response(customerCareOnlineOrderDataSchema),
    }),
  }),
  customers: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "customerCare.operations.customers.list",
      auth: "permission:customer.read",
      method: "get",
      path: "/workbench/customers",
      request: { query: customerCareCustomerQuerySchema },
      response: response(customerCareCustomerListDataSchema),
    }),
    create: defineOperation({
      ...common,
      operationId: "customerCare.operations.customers.create",
      auth: "permission:customer.update",
      method: "post",
      path: "/workbench/customers",
      request: { body: customerCareCustomerCreateBodySchema },
      response: response(customerCareCustomerDataSchema, 201),
    }),
    update: defineOperation({
      ...common,
      operationId: "customerCare.operations.customers.update",
      auth: "permission:customer.update",
      method: "patch",
      path: "/workbench/customers/:id",
      request: {
        params: customerCareIdParamsSchema,
        body: customerCareCustomerUpdateBodySchema,
      },
      response: response(customerCareCustomerDataSchema),
    }),
    history: Object.freeze({
      get: defineOperation({
        ...common,
        operationId:
          "customerCare.operations.customers.history.get",
        auth: "permission:customer.read",
        method: "get",
        path: "/workbench/customers/:id/history",
        request: { params: customerCareIdParamsSchema },
        response: response(customerCareHistoryDataSchema),
      }),
    }),
  }),
  tickets: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "customerCare.operations.tickets.list",
      auth:
        "permissions:customer.read|repair.read|workflow.approve",
      method: "get",
      path: "/workbench/customer-tickets",
      request: { query: customerCareStatusQuerySchema },
      response: response(customerCareTicketListDataSchema),
    }),
    create: defineOperation({
      ...common,
      operationId: "customerCare.operations.tickets.create",
      auth: "permissions:customer.read|repair.create",
      method: "post",
      path: "/workbench/customer-tickets",
      request: { body: customerCareTicketCreateBodySchema },
      response: response(customerCareTicketDataSchema, 201),
    }),
    updateStatus: defineOperation({
      ...common,
      operationId:
        "customerCare.operations.tickets.updateStatus",
      auth:
        "permissions:customer.read|repair.update|workflow.approve",
      method: "patch",
      path: "/workbench/customer-tickets/:id/status",
      request: {
        params: customerCareIdParamsSchema,
        body: customerCareTicketStatusBodySchema,
      },
      response: response(customerCareTicketDataSchema),
    }),
  }),
});

export { customerCareOperations };
