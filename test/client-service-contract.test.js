import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const serviceDirectory = path.join(directory, "../src/modules/client/service");

function toPlainData(value) {
  return JSON.parse(JSON.stringify(value));
}

function createService(prisma, serviceFile) {
  return loadModuleWithMocks(path.join(serviceDirectory, serviceFile), {
    "@/modules/client/service/client-catalog.service.js": {
      getCategoryBySlug: async () => undefined,
      getPageSection: async () => undefined,
      getProductBySlug: async () => undefined,
      listBanners: async () => [],
      listCategories: async () => [],
      listPageSections: async () => [],
      listProducts: async () => [],
      listVideos: async () => [],
    },
    "@/config/prisma.js": { default: prisma },
    "@/modules/client/service/client-location.service.js": {
      listBranches: async () => [],
      resolveNearestBranchForCustomerTicket: async () => null,
      resolveNearestBranchForOrder: async () => null,
    },
    "@/config/env.js": { default: {} },
    "@/config/cloudinary.js": {
      uploadImage: async () => "https://example.test/image",
      uploadVideo: async () => "https://example.test/video",
    },
    "@/shared/utils/date.js": { parseOptionalDate: () => null },
    "@/shared/constants/roles.js": {
      ROLES: { CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF", TECHNICAL_STAFF: "TECHNICAL_STAFF" },
    },
    "@/shared/services/shipping.service.js": { estimateShippingFee: async () => 0 },
    "@/modules/shipping/service/ghn.service.js": { calculateFee: async () => 0 },
    "@/modules/shipping/service/shipping.service.js": { getGhnShopId: async () => null },
    "@/modules/shipping/service/admin-address-mapper.service.js": {
      resolveAdministrativeAddressToGhn: async () => null,
    },
    "@/shared/services/openai.service.js": { analyzeSupportMessageWithOpenAI: async () => null },
    "@/modules/client/service/client-service.helpers.js": {
      normalizeText: (value) => String(value || "").toLowerCase(),
      pagination: () => ({}),
      toNumber: (value) => (value == null ? 0 : Number(value)),
    },
  });
}

test("online order listing stays customer-scoped and normalizes money fields", async () => {
  const calls = [];
  const service = await createService({
    order: {
      findMany: async (query) => {
        calls.push(query);
        return [{
          id: 17,
          totalAmount: "1450000",
          shippingFee: "30000",
          items: [{ price: "1450000" }],
        }];
      },
      count: async () => 1,
    },
  }, "client-online-order.service.js");

  const result = await service.listOnlineOrders(8, { page: 2, limit: 10, status: "SHIPPING" });

  assert.deepEqual(toPlainData(calls[0].where), {
    customerId: 8,
    status: { in: ["READY_TO_SHIP", "SHIPPING"] },
  });
  assert.equal(calls[0].skip, 10);
  assert.equal(result.items[0].totalAmount, 1450000);
  assert.equal(result.items[0].shippingFee, 30000);
  assert.equal(result.items[0].items[0].price, 1450000);
  assert.equal(result.total, 1);
});

test("marking a notification read verifies customer ownership before updating it", async () => {
  const calls = [];
  const service = await createService({
    notification: {
      findFirst: async (query) => {
        calls.push({ type: "findFirst", query });
        return { id: 42 };
      },
      update: async (query) => {
        calls.push({ type: "update", query });
        return { id: 42, isRead: true };
      },
    },
  }, "client-notification.service.js");

  const notification = await service.markNotificationRead(9, 42);

  assert.deepEqual(toPlainData(calls), [
    { type: "findFirst", query: { where: { id: 42, userId: 9 }, select: { id: true } } },
    { type: "update", query: { where: { id: 42 }, data: { isRead: true }, select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      entityType: true,
      entityId: true,
      actionUrl: true,
      metadata: true,
      createdAt: true,
    } } },
  ]);
  assert.equal(notification.isRead, true);
});
