import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/content-management/service/content-management.service.js",
);
const repositoryPath = path.join(
  directory,
  "../src/modules/content-management/repository/content-management.repository.js",
);

const toPlain = (value) => JSON.parse(JSON.stringify(value));

async function loadContentService({
  repoOverrides = {},
  warehouses = [],
} = {}) {
  const repo = {
    findCategoryById: async () => null,
    findCategorySlugOwner: async () => null,
    findProductSlugOwner: async () => null,
    findProductSkuOwner: async () => null,
    findProductVariantSkuOwner: async () => null,
    createCategory: async () => null,
    createProduct: async () => null,
    ...repoOverrides,
  };
  const inventoryWrites = [];
  const roleNotifications = [];
  const audits = [];
  const events = [];
  const prisma = {
    $transaction: async (callback) => callback({
      warehouse: { findMany: async () => warehouses },
      inventory: {
        createMany: async (args) => {
          inventoryWrites.push(toPlain(args));
          return { count: args.data.length };
        },
      },
    }),
  };

  const service = await loadModuleWithMocks(servicePath, {
    "@/modules/content-management/repository/content-management.repository.js": repo,
    "@/modules/content-management/validation/content-management.validation.js": {
      ALLOWED_SECTION_KEYS: ["home.hero"],
    },
    "@/config/cloudinary.js": {
      uploadImage: async () => "https://example.test/image.jpg",
      uploadVideo: async () => "https://example.test/video.mp4",
    },
    "@/shared/audit/audit.service.js": {
      recordAudit: async (entry) => audits.push(toPlain(entry)),
    },
    "@/shared/realtime/event-bus.js": {
      publishToRole: (...args) => events.push(toPlain(args)),
    },
    "@/shared/utils/pagination.js": {
      pagination: (page, limit, total) => ({ page, limit, total }),
    },
    "@/config/prisma.js": { default: prisma },
    "@/shared/notifications/operational-notification.repository.js": {
      notifyRole: async (_tx, payload) => roleNotifications.push(toPlain(payload)),
    },
    "@/shared/constants/roles.js": {
      ROLES: {
        WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
      },
    },
  });

  return { service, inventoryWrites, roleNotifications, audits, events };
}

test("creating a product derives SKU, initializes active-branch inventory, and notifies planning roles", async () => {
  const productCreates = [];
  const product = { id: 81, name: "Robot X", slug: "Robot X", sku: "robot-x" };
  const { service, inventoryWrites, roleNotifications, audits } = await loadContentService({
    warehouses: [{ id: 10, branchId: 4, branch: { name: "District 4" } }],
    repoOverrides: {
      findCategoryById: async () => ({ id: 3 }),
      createProduct: async (data) => {
        productCreates.push(toPlain(data));
        return product;
      },
    },
  });

  const result = await service.createProduct(
    {
      name: "Robot X",
      slug: "Robot X",
      priceOnline: 123,
      categoryId: 3,
    },
    { userId: 1 },
  );

  assert.equal(result.id, 81);
  assert.deepEqual(productCreates[0], {
    name: "Robot X",
    slug: "Robot X",
    priceOnline: 123,
    categoryId: 3,
    sku: "robot-x",
    pricePos: 123,
    status: "ACTIVE",
  });
  assert.deepEqual(inventoryWrites, [{
    data: [{ warehouseId: 10, productId: 81, availableQuantity: 0 }],
    skipDuplicates: true,
  }]);
  assert.equal(roleNotifications.length, 2);
  assert.equal(audits.at(-1).action, "product.create");
});

test("duplicate category slugs are rejected before category persistence", async () => {
  let creates = 0;
  const { service } = await loadContentService({
    repoOverrides: {
      findCategorySlugOwner: async () => ({ id: 7 }),
      createCategory: async () => {
        creates += 1;
        return null;
      },
    },
  });

  await assert.rejects(
    () => service.createCategory({ name: "Vacuum", slug: "vacuum" }, {}, { userId: 1 }),
    (error) => error?.code === "CATEGORY_SLUG_EXISTS",
  );
  assert.equal(creates, 0);
});

test("page section lookup rejects keys outside the controlled content catalog", async () => {
  let reads = 0;
  const { service } = await loadContentService({
    repoOverrides: {
      findPageSectionByKey: async () => {
        reads += 1;
        return null;
      },
    },
  });

  await assert.rejects(
    () => service.getPageSection("admin.hidden"),
    (error) => error?.code === "SECTION_KEY_NOT_ALLOWED",
  );
  assert.equal(reads, 0);
});

test("product repository excludes deleted products and applies catalog filters", async () => {
  const queries = [];
  const repository = await loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": {
      default: {
        product: {
          findMany: async (query) => {
            queries.push(toPlain(query));
            return [];
          },
          count: async (query) => {
            queries.push(toPlain(query));
            return 0;
          },
        },
      },
    },
  });

  const result = await repository.findProducts({
    categoryId: "9",
    includeInactive: false,
    isFeatured: true,
    search: "robot",
    view: "catalog",
  });

  assert.deepEqual(toPlain(result), { items: [], total: 0 });
  assert.deepEqual(queries[0].where, {
    deletedAt: null,
    displayStatus: { in: ["ACTIVE", "OUT_OF_STOCK"] },
    status: "ACTIVE",
    categoryId: 9,
    isFeatured: true,
    OR: [
      { name: { contains: "robot", mode: "insensitive" } },
      { sku: { contains: "robot", mode: "insensitive" } },
      { brand: { contains: "robot", mode: "insensitive" } },
      { slug: { contains: "robot", mode: "insensitive" } },
      { shortDescription: { contains: "robot", mode: "insensitive" } },
    ],
  });
  assert.ok(queries[0].select);
  assert.deepEqual(queries[1], { where: queries[0].where });
});
