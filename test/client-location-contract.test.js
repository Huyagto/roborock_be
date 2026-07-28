import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/client/service/client-location.service.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadLocationService(prisma, { calculateGhnFee } = {}) {
  return loadModuleWithMocks(servicePath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/cache/memory-cache.js": {
      remember: async (_key, compute) => compute(),
    },
    "@/shared/services/shipping.service.js": {
      estimateShippingFee: () => 99_000,
    },
    "@/modules/shipping/service/ghn.service.js": {
      calculateFee: calculateGhnFee || (async () => ({ fee: 75_000 })),
    },
    "@/modules/shipping/service/shipping.service.js": {
      getGhnShopId: (branch) => `shop-${branch.id}`,
    },
    "@/modules/shipping/service/admin-address-mapper.service.js": {
      resolveAdministrativeAddressToGhn: async () => ({
        toDistrictId: 1,
        toWardCode: "0101",
      }),
    },
    "@/modules/client/service/client-service.helpers.js": {
      normalizeText: (value) =>
        String(value || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d")
          .toLowerCase(),
      toNumber: (value) => Number(value || 0),
    },
    "@/shared/utils/date.js": {
      parseOptionalDate: () => null,
    },
  });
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

test("branch lookup prioritizes a fully stocked branch and uses its GHN quote", async () => {
  const ghnCalls = [];
  const service = await loadLocationService(
    {
      branch: {
        findMany: async () => [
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
      },
      inventory: {
        groupBy: async () => [
          {
            productId: 11,
            warehouseId: 20,
            _sum: { availableQuantity: 2 },
          },
        ],
      },
      warehouse: {
        findMany: async () => [
          { id: 10, branchId: 1 },
          { id: 20, branchId: 2 },
        ],
      },
      product: {
        findMany: async () => [
          { id: 11, weight: 800, priceOnline: 12_000_000 },
        ],
      },
    },
    {
      calculateGhnFee: async (shopId, parcel) => {
        ghnCalls.push({ shopId, parcel: toPlain(parcel) });
        return { fee: 42_000 };
      },
    },
  );

  const branches = await service.listBranches({
    items: JSON.stringify([{ productId: 11, quantity: 2 }]),
    districtId: "1",
    wardCode: "0101",
    latitude: "10.78",
    longitude: "106.71",
  });

  assert.equal(branches[0].id, 2);
  assert.equal(branches[0].stockStatus, "IN_STOCK");
  assert.equal(branches[0].isRecommended, true);
  assert.equal(branches[0].estimatedShippingFee, 42_000);
  assert.deepEqual(ghnCalls, [
    {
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
    },
  ]);
});

test("branch lookup preserves the display fields stored in the database", async () => {
  const databaseBranch = {
    ...activeBranch({
      id: 7,
      name: "Showroom dữ liệu thực",
      latitude: 16.0544,
      longitude: 108.2022,
    }),
    address: "99 Bạch Đằng, Hải Châu, Đà Nẵng",
    city: "Đà Nẵng",
    district: "Hải Châu",
    email: "q1@roborock.com",
  };
  const service = await loadLocationService({
    branch: { findMany: async () => [databaseBranch] },
    product: { findMany: async () => [] },
  });

  const [branch] = await service.listBranches({});

  assert.equal(branch.name, databaseBranch.name);
  assert.equal(branch.address, databaseBranch.address);
  assert.equal(branch.city, databaseBranch.city);
  assert.equal(branch.district, databaseBranch.district);
});

test("nearest-order routing rejects an order when no active branch is available", async () => {
  const service = await loadLocationService({
    branch: { findMany: async () => [] },
  });

  await assert.rejects(
    () =>
      service.resolveNearestBranchForOrder({
        items: [],
        shipping: { address: "1 Nguyen Hue" },
      }),
    (error) => error?.code === "BRANCH_NOT_AVAILABLE" && error?.status === 400,
  );
});
