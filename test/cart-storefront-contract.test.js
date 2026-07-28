import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import apiRouter from "../src/routes/index.js";
import { cartStorefrontOperations } from "../src/modules/cart/contract/cart-storefront.contract.js";
import cartRouter from "../src/modules/cart/routes/cart-storefront.route.js";
import {
  cartStorefrontAddItemBodySchema,
  cartStorefrontDataSchema,
  cartStorefrontProductIdParamsSchema,
  cartStorefrontUpdateItemBodySchema,
} from "../src/modules/cart/validation/cart-storefront.validation.js";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const cartControllerPath = path.join(
  directory,
  "../src/modules/cart/controller/cart.controller.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function listRouterOperations(router) {
  return router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((method) => ({
        method,
        path: layer.route.path,
      })),
    );
}

function listContractOperations() {
  return [
    cartStorefrontOperations.get,
    cartStorefrontOperations.items.add,
    cartStorefrontOperations.items.update,
    cartStorefrontOperations.items.remove,
    cartStorefrontOperations.clear,
  ];
}

test("cart storefront contract preserves all five authenticated URLs", () => {
  assert.deepEqual(
    listContractOperations().map(
      ({ operationId, owner, audience, auth, method, path: routePath }) => ({
        operationId,
        owner,
        audience,
        auth,
        method,
        path: routePath,
      }),
    ),
    [
      {
        operationId: "cart.storefront.get",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "get",
        path: "/cart",
      },
      {
        operationId: "cart.storefront.items.add",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "post",
        path: "/cart/items",
      },
      {
        operationId: "cart.storefront.items.update",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "patch",
        path: "/cart/items",
      },
      {
        operationId: "cart.storefront.items.remove",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "delete",
        path: "/cart/items/:productId",
      },
      {
        operationId: "cart.storefront.clear",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "delete",
        path: "/cart",
      },
    ],
  );
});

test("cart module owns the full contract paths and is mounted at API root", () => {
  assert.deepEqual(
    listRouterOperations(cartRouter),
    listContractOperations().map(({ method, path: routePath }) => ({
      method,
      path: routePath,
    })),
  );

  const cartMounts = apiRouter.stack.filter(
    (layer) => layer.handle === cartRouter,
  );
  assert.equal(cartMounts.length, 1);
  assert.equal(
    cartMounts[0].slash,
    true,
    "cart router must be mounted at API root because its contract owns /cart",
  );
});

test("cart request and response schemas coerce wire IDs and tolerate legacy extras", () => {
  assert.deepEqual(
    toPlain(cartStorefrontAddItemBodySchema.parse({
      productId: "41",
      quantity: "2",
      legacySource: "quick-add",
    })),
    {
      productId: 41,
      quantity: 2,
      legacySource: "quick-add",
    },
  );
  assert.deepEqual(
    toPlain(cartStorefrontUpdateItemBodySchema.parse({
      productId: 41,
      quantity: "0",
    })),
    { productId: 41, quantity: 0 },
  );
  assert.deepEqual(
    toPlain(cartStorefrontProductIdParamsSchema.parse({
      productId: "41",
    })),
    { productId: 41 },
  );

  const cart = cartStorefrontDataSchema.parse({
    id: 3,
    customerId: 8,
    createdAt: "2026-07-29T00:00:00.000Z",
    updatedAt: "2026-07-29T00:00:00.000Z",
    totalAmount: 5990000,
    items: [{
      id: 5,
      cartId: 3,
      productId: 41,
      quantity: 1,
      product: {
        id: 41,
        name: "Roborock Q10 PF",
        sku: "RR-Q10-PF",
        thumbnail: null,
        priceOnline: "5990000.00",
        status: "ACTIVE",
        legacyProductField: true,
      },
      legacyLineField: "kept",
    }],
    legacyCartField: "kept",
  });

  assert.equal(cart.legacyCartField, "kept");
  assert.equal(cart.items[0].legacyLineField, "kept");
  assert.equal(cart.items[0].product.legacyProductField, true);
  assert.throws(
    () =>
      cartStorefrontAddItemBodySchema.parse({
        productId: 41,
        quantity: 0,
      }),
    /quantity/,
  );
});

test("cart controller scopes item removal to the authenticated customer", async () => {
  const serviceCalls = [];
  const responses = [];
  const controller = await loadModuleWithMocks(cartControllerPath, {
    "@/modules/cart/service/cart.service.js": {
      removeFromCart: async (...args) => {
        serviceCalls.push(args);
        return { id: 3, customerId: args[0], items: [] };
      },
    },
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responses.push({ status, message, data });
        return data;
      },
    },
    "@/shared/constants/messages.js": {
      default: {
        CART: {
          REMOVE_ITEM_SUCCESS: "Item removed from cart successfully",
        },
      },
    },
  });

  await controller.removeFromCart(
    {
      user: { id: 8 },
      validated: { productId: 41 },
      params: { productId: "999" },
    },
    {},
    () => undefined,
  );

  assert.deepEqual(toPlain(serviceCalls), [[8, 41]]);
  assert.equal(responses[0].status, 200);
  assert.equal(responses[0].data.customerId, 8);
});
