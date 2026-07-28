import { defineOperation } from "@/shared/contracts/operation.js";
import {
  ordersStorefrontCreateBodySchema,
  ordersStorefrontCreateDataSchema,
  ordersStorefrontDetailDataSchema,
  ordersStorefrontIdParamsSchema,
  ordersStorefrontListDataSchema,
  ordersStorefrontListQuerySchema,
} from "@/modules/orders/validation/orders-storefront.validation.js";

const commonMetadata = Object.freeze({
  owner: "orders",
  audience: "storefront",
  auth: "customer",
  source: "src/modules/orders/contract/orders-storefront.contract.js",
});

function successResponse(data, status = 200) {
  return {
    status,
    envelope: "success",
    data,
  };
}

const ordersStorefrontOperations = Object.freeze({
  create: defineOperation({
    ...commonMetadata,
    operationId: "orders.storefront.create",
    method: "post",
    path: "/client/orders",
    request: { body: ordersStorefrontCreateBodySchema },
    response: successResponse(ordersStorefrontCreateDataSchema, 201),
  }),
  list: defineOperation({
    ...commonMetadata,
    operationId: "orders.storefront.list",
    method: "get",
    path: "/client/orders",
    request: { query: ordersStorefrontListQuerySchema },
    response: successResponse(ordersStorefrontListDataSchema),
  }),
  listMine: defineOperation({
    ...commonMetadata,
    operationId: "orders.storefront.listMine",
    method: "get",
    path: "/client/orders/me",
    request: { query: ordersStorefrontListQuerySchema },
    response: successResponse(ordersStorefrontListDataSchema),
  }),
  getById: defineOperation({
    ...commonMetadata,
    operationId: "orders.storefront.getById",
    method: "get",
    path: "/client/orders/:id",
    request: { params: ordersStorefrontIdParamsSchema },
    response: successResponse(ordersStorefrontDetailDataSchema),
  }),
});

export { ordersStorefrontOperations };
