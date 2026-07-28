import { defineOperation } from "@/shared/contracts/operation.js";
import {
  cartStorefrontAddItemBodySchema,
  cartStorefrontDataSchema,
  cartStorefrontProductIdParamsSchema,
  cartStorefrontUpdateItemBodySchema,
} from "@/modules/cart/validation/cart-storefront.validation.js";

const commonMetadata = Object.freeze({
  owner: "cart",
  audience: "storefront",
  auth: "customer",
  source: "src/modules/cart/contract/cart-storefront.contract.js",
});

function successResponse() {
  return {
    status: 200,
    envelope: "success",
    data: cartStorefrontDataSchema,
  };
}

const cartStorefrontOperations = Object.freeze({
  get: defineOperation({
    ...commonMetadata,
    operationId: "cart.storefront.get",
    method: "get",
    path: "/cart",
    response: successResponse(),
  }),
  items: Object.freeze({
    add: defineOperation({
      ...commonMetadata,
      operationId: "cart.storefront.items.add",
      method: "post",
      path: "/cart/items",
      request: { body: cartStorefrontAddItemBodySchema },
      response: successResponse(),
    }),
    update: defineOperation({
      ...commonMetadata,
      operationId: "cart.storefront.items.update",
      method: "patch",
      path: "/cart/items",
      request: { body: cartStorefrontUpdateItemBodySchema },
      response: successResponse(),
    }),
    remove: defineOperation({
      ...commonMetadata,
      operationId: "cart.storefront.items.remove",
      method: "delete",
      path: "/cart/items/:productId",
      request: { params: cartStorefrontProductIdParamsSchema },
      response: successResponse(),
    }),
  }),
  clear: defineOperation({
    ...commonMetadata,
    operationId: "cart.storefront.clear",
    method: "delete",
    path: "/cart",
    response: successResponse(),
  }),
});

export { cartStorefrontOperations };
