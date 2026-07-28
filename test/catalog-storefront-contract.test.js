import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import catalogRouter from "../src/modules/catalog/routes/catalog-storefront.route.js";
import { catalogStorefrontOperations } from "../src/modules/catalog/contract/catalog-storefront.contract.js";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const catalogServicePath = path.join(
  directory,
  "../src/modules/catalog/service/catalog-storefront.service.js",
);
const catalogControllerPath = path.join(
  directory,
  "../src/modules/catalog/controller/catalog-storefront.controller.js",
);

function toPlainData(value) {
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

test("catalog storefront operations expose stable IDs and preserved client URLs", () => {
  assert.deepEqual(
    [
      catalogStorefrontOperations.categories.list,
      catalogStorefrontOperations.categories.getBySlug,
      catalogStorefrontOperations.products.list,
      catalogStorefrontOperations.products.getBySlug,
    ].map(({ operationId, method, path }) => ({
      operationId,
      method,
      path,
    })),
    [
      {
        operationId: "catalog.storefront.categories.list",
        method: "get",
        path: "/client/categories",
      },
      {
        operationId: "catalog.storefront.categories.getBySlug",
        method: "get",
        path: "/client/categories/:slug",
      },
      {
        operationId: "catalog.storefront.products.list",
        method: "get",
        path: "/client/products",
      },
      {
        operationId: "catalog.storefront.products.getBySlug",
        method: "get",
        path: "/client/products/:slug",
      },
    ],
  );
});

test("catalog router registers all contract paths", () => {
  const contractOperations = [
    catalogStorefrontOperations.categories.list,
    catalogStorefrontOperations.categories.getBySlug,
    catalogStorefrontOperations.products.list,
    catalogStorefrontOperations.products.getBySlug,
  ].map(({ method, path }) => ({ method, path }));

  assert.deepEqual(listRouterOperations(catalogRouter), contractOperations);
});

test("catalog product listing preserves public filters and pagination", async () => {
  const repositoryCalls = [];
  const service = await loadModuleWithMocks(catalogServicePath, {
    "@/modules/catalog/repository/catalog-storefront.repository.js": {
      findProducts: async (query) => {
        repositoryCalls.push(query);
        return { items: [{ id: 41 }], total: 11 };
      },
    },
    "@/shared/cache/memory-cache.js": {
      remember: async (_key, loader) => loader(),
    },
    "@/shared/utils/pagination.js": {
      pagination: (page, limit, total) => ({
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      }),
    },
  });

  const result = await service.listProducts({
    page: 2,
    limit: 5,
    categorySlug: "robot-hut-bui",
    view: "full",
  });

  assert.deepEqual(toPlainData(repositoryCalls), [{
    page: 2,
    limit: 5,
    categorySlug: "robot-hut-bui",
    view: "full",
    includeInactive: false,
    skip: 5,
    take: 5,
  }]);
  assert.deepEqual(toPlainData(result), {
    items: [{ id: 41 }],
    pagination: {
      page: 2,
      limit: 5,
      total: 11,
      totalPages: 3,
    },
  });
});

test("catalog controller preserves the public response and cache contract", async () => {
  const serviceCalls = [];
  const responses = [];
  const controller = await loadModuleWithMocks(catalogControllerPath, {
    "@/modules/catalog/service/catalog-storefront.service.js": {
      listProducts: async (query) => {
        serviceCalls.push(query);
        return { items: [{ id: 9 }] };
      },
    },
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responses.push({ status, message, data });
        return data;
      },
    },
  });
  const headers = [];
  const nextCalls = [];

  await controller.listProducts(
    { validated: { page: 1, limit: 12 } },
    { set: (...args) => headers.push(args) },
    (error) => nextCalls.push(error),
  );

  assert.deepEqual(toPlainData(serviceCalls), [{ page: 1, limit: 12 }]);
  assert.deepEqual(toPlainData(headers), [[
    "Cache-Control",
    "public, max-age=60, stale-while-revalidate=120",
  ]]);
  assert.deepEqual(toPlainData(responses), [{
    status: 200,
    message: "Client products retrieved successfully",
    data: { items: [{ id: 9 }] },
  }]);
  assert.deepEqual(nextCalls, []);
});
