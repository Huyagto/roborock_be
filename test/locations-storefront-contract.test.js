import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { locationsStorefrontOperations } from "../src/modules/locations/contract/locations-storefront.contract.js";
import locationsRouter from "../src/modules/locations/routes/locations-storefront.route.js";
import {
  locationsStorefrontBranchesListDataSchema,
  locationsStorefrontBranchesListQuerySchema,
} from "../src/modules/locations/validation/locations-storefront.validation.js";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/locations/service/locations-storefront.service.js",
);
const controllerPath = path.join(
  directory,
  "../src/modules/locations/controller/locations-storefront.controller.js",
);
const repositoryPath = path.join(
  directory,
  "../src/modules/locations/repository/locations.repository.js",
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

function activeBranch({
  id,
  name,
  latitude,
  longitude,
  sortOrder = 0,
}) {
  return {
    id,
    name,
    address: `Address ${id}`,
    city: "Ho Chi Minh",
    district: `Quan ${id}`,
    phone: null,
    email: `branch-${id}@example.test`,
    openingHours: null,
    mapEmbedUrl: null,
    latitude,
    longitude,
    storeType: "SHOWROOM",
    status: "ACTIVE",
    sortOrder,
    images: [],
  };
}

async function loadLocationsService({
  branches = [],
  stockRows = [],
  warehouses = [],
  products = [],
  calculateGhnFee = async () => ({ fee: 75_000 }),
} = {}) {
  return loadModuleWithMocks(servicePath, {
    "@/modules/locations/repository/locations.repository.js": {
      findCustomerDefaultAddress: async () => "",
      findShippingProducts: async () => products,
      listActiveBranches: async () => branches,
      listBranchWarehouses: async () => warehouses,
      listInventoryByProductAndWarehouse: async () => stockRows,
    },
    "@/modules/locations/adapter/locations-shipping.adapter.js": {
      locationsShippingAdapter: {
        calculateGhnFee,
        estimateShippingFee: () => 99_000,
        getGhnShopId: (branch) => `shop-${branch.id}`,
        resolveAdministrativeAddressToGhn: async () => ({
          toDistrictId: 1,
          toWardCode: "0101",
        }),
      },
    },
    "@/shared/cache/memory-cache.js": {
      remember: async (_key, compute) => compute(),
    },
  });
}

test("locations contract owns the public full-path branches operation", () => {
  assert.deepEqual(
    {
      operationId:
        locationsStorefrontOperations.branches.list.operationId,
      owner: locationsStorefrontOperations.branches.list.owner,
      audience:
        locationsStorefrontOperations.branches.list.audience,
      auth: locationsStorefrontOperations.branches.list.auth,
      method: locationsStorefrontOperations.branches.list.method,
      path: locationsStorefrontOperations.branches.list.path,
    },
    {
      operationId: "locations.storefront.branches.list",
      owner: "locations",
      audience: "storefront",
      auth: "public",
      method: "get",
      path: "/client/branches",
    },
  );
  assert.deepEqual(listRouterOperations(locationsRouter), [
    { method: "get", path: "/client/branches" },
  ]);
});

test("locations wire schemas coerce query coordinates and tolerate branch extras", () => {
  const query = locationsStorefrontBranchesListQuerySchema.parse({
    districtId: "1",
    latitude: "10.78",
    longitude: "106.71",
    items: JSON.stringify([{ productId: 11, quantity: 2 }]),
  });
  const data = locationsStorefrontBranchesListDataSchema.parse([
    {
      ...activeBranch({
        id: 2,
        name: "Available branch",
        latitude: 10.78,
        longitude: 106.71,
      }),
      imageUrl: null,
      heroImageUrl: null,
      thumbnailUrl: null,
      imageAlt: "Available branch",
      stockStatus: "IN_STOCK",
      availableQuantity: 2,
      requestedQuantity: 2,
      distanceKm: 0,
      distance: "100 m",
      locationMatchScore: 3,
      stockRank: 0,
      isRecommended: true,
      estimatedShippingFee: 42_000,
      legacyDisplayField: "kept",
    },
  ]);

  assert.equal(query.districtId, 1);
  assert.equal(query.latitude, 10.78);
  assert.equal(data[0].legacyDisplayField, "kept");
});

test("locations service prioritizes stocked branch and preserves GHN parcel behavior", async () => {
  const ghnCalls = [];
  const service = await loadLocationsService({
    branches: [
      activeBranch({
        id: 1,
        name: "Out of stock branch",
        latitude: 10.77,
        longitude: 106.7,
      }),
      activeBranch({
        id: 2,
        name: "Available branch",
        latitude: 10.78,
        longitude: 106.71,
      }),
    ],
    stockRows: [{
      productId: 11,
      warehouseId: 20,
      _sum: { availableQuantity: 2 },
    }],
    warehouses: [
      { id: 10, branchId: 1 },
      { id: 20, branchId: 2 },
    ],
    products: [{
      id: 11,
      weight: 800,
      priceOnline: 12_000_000,
    }],
    calculateGhnFee: async (shopId, parcel) => {
      ghnCalls.push({ shopId, parcel: toPlain(parcel) });
      return { fee: 42_000 };
    },
  });

  const branches = await service.listBranches({
    items: JSON.stringify([{ productId: 11, quantity: 2 }]),
    districtId: 1,
    wardCode: "0101",
    latitude: 10.78,
    longitude: 106.71,
  });

  assert.equal(branches[0].id, 2);
  assert.equal(branches[0].stockStatus, "IN_STOCK");
  assert.equal(branches[0].isRecommended, true);
  assert.equal(branches[0].estimatedShippingFee, 42_000);
  assert.deepEqual(ghnCalls, [{
    shopId: "shop-2",
    parcel: {
      toDistrictId: 1,
      toWardCode: "0101",
      serviceTypeId: 2,
      weight: 1600,
      length: 30,
      width: 30,
      height: 30,
      insuranceValue: 24_000_000,
    },
  }]);
});

test("locations routing rejects checkout when no active branch exists", async () => {
  const service = await loadLocationsService();

  await assert.rejects(
    () =>
      service.resolveNearestBranchForOrder({
        items: [],
        shipping: { address: "1 Nguyen Hue" },
      }),
    (error) =>
      error?.code === "BRANCH_NOT_AVAILABLE" &&
      error?.status === 400,
  );
});

test("locations controller preserves cache and success response contract", async () => {
  const serviceCalls = [];
  const headers = [];
  const responses = [];
  const controller = await loadModuleWithMocks(controllerPath, {
    "@/modules/locations/service/locations-storefront.service.js": {
      listBranches: async (query) => {
        serviceCalls.push(query);
        return [{ id: 2 }];
      },
    },
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responses.push({ status, message, data });
        return data;
      },
    },
  });

  await controller.listBranches(
    { validated: { districtId: 1 } },
    {
      set: (name, value) => headers.push({ name, value }),
    },
    () => undefined,
  );

  assert.deepEqual(toPlain(serviceCalls), [{ districtId: 1 }]);
  assert.deepEqual(headers, [{
    name: "Cache-Control",
    value:
      "public, max-age=30, stale-while-revalidate=60",
  }]);
  assert.deepEqual(responses, [{
    status: 200,
    message: "Client branches retrieved successfully",
    data: [{ id: 2 }],
  }]);
});

test("locations repository keeps public branch and stock reads explicit", async () => {
  const calls = [];
  const repository = await loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": {
      default: {
        branch: {
          findMany: async (query) => {
            calls.push(["branch", query]);
            return [];
          },
        },
        inventory: {
          groupBy: async (query) => {
            calls.push(["inventory", query]);
            return [];
          },
        },
        warehouse: {
          findMany: async (query) => {
            calls.push(["warehouse", query]);
            return [];
          },
        },
      },
    },
  });

  await repository.listActiveBranches();
  await repository.listInventoryByProductAndWarehouse({
    branchIds: [2],
    productIds: [11],
  });
  await repository.listBranchWarehouses([2]);

  assert.deepEqual(toPlain(calls[0][1].where), {
    status: "ACTIVE",
  });
  assert.deepEqual(toPlain(calls[1][1].where), {
    productId: { in: [11] },
    warehouse: { branchId: { in: [2] } },
  });
  assert.deepEqual(toPlain(calls[2][1].where), {
    branchId: { in: [2] },
  });
});
