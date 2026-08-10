import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { inventoryOperations } from "../src/modules/inventory/contract/inventory-operations.contract.js";
import inventoryRouter from "../src/modules/inventory/routes/inventory-operations.route.js";
import {
  inventoryPickCompleteBodySchema,
  inventoryPickParamsSchema,
  inventoryStocktakingCreateBodySchema,
  inventoryStocktakingItemsQuerySchema,
  inventoryStocktakingItemsSaveBodySchema,
  inventoryStocktakingStatusBodySchema,
} from "../src/modules/inventory/validation/inventory-operations.validation.js";

const directory = path.dirname(fileURLToPath(import.meta.url));

function operations() {
  return [
    inventoryOperations.evidence.uploadImage,
    inventoryOperations.allocations.list,
    inventoryOperations.allocations.act,
    inventoryOperations.warehouses.list,
    inventoryOperations.stock.list,
    inventoryOperations.stockHistory.list,
    inventoryOperations.alerts.lowStock.list,
    inventoryOperations.importReceipts.list,
    inventoryOperations.stocktakings.list,
    inventoryOperations.stocktakings.create,
    inventoryOperations.stocktakings.detail,
    inventoryOperations.stocktakings.items.list,
    inventoryOperations.stocktakings.items.save,
    inventoryOperations.stocktakings.updateStatus,
    inventoryOperations.faultyProducts.list,
    inventoryOperations.faultyProducts.create,
    inventoryOperations.faultyProducts.updateStatus,
    inventoryOperations.faultyProducts.escalate,
    inventoryOperations.pickRequests.list,
    inventoryOperations.pickRequests.complete,
    inventoryOperations.pickRequests.reject,
    inventoryOperations.stocktakingDiscrepancies.list,
    inventoryOperations.stocktakingDiscrepancies.report,
    inventoryOperations.stocktakingDiscrepancies.review,
  ];
}

test("inventory contract owns all twenty-four characterized workbench routes", () => {
  const list = operations();
  assert.equal(list.length, 24);
  assert.equal(new Set(list.map(({ operationId }) => operationId)).size, 24);
  assert.equal(
    new Set(list.map(({ method, path: routePath }) =>
      `${method.toUpperCase()} ${routePath}`)).size,
    24,
  );
  assert.deepEqual(
    list.filter(({ response }) => response.status === 201)
      .map(({ operationId }) => operationId),
    [
      "inventory.operations.evidence.uploadImage",
      "inventory.operations.stocktakings.create",
      "inventory.operations.faultyProducts.create",
    ],
  );
});

test("inventory router keeps auth first and one route per contract", () => {
  assert.equal(inventoryRouter.stack.length, 25);
  assert.equal(inventoryRouter.stack[0].route, undefined);
  assert.equal(
    inventoryRouter.stack[0].handle.name,
    "authMiddleware",
  );
  const actual = inventoryRouter.stack.slice(1).map((layer) =>
    `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`);
  const expected = operations().map(({ method, path: routePath }) =>
    `${method.toUpperCase()} ${routePath}`);
  assert.deepEqual(actual, expected);
});

test("inventory validation preserves coercion and stocktaking batch safeguards", () => {
  assert.deepEqual(
    inventoryPickParamsSchema.parse({ type: "pos", id: "8" }),
    { type: "pos", id: 8 },
  );
  assert.equal(
    inventoryPickCompleteBodySchema.safeParse({}).success,
    false,
  );
  assert.deepEqual(
    inventoryPickCompleteBodySchema.parse({
      evidenceUrl: "https://res.cloudinary.com/demo/evidence.jpg",
      items: [{ itemId: "12", serialNumbers: ["RR-SERIAL-001"] }],
    }),
    {
      evidenceUrl: "https://res.cloudinary.com/demo/evidence.jpg",
      items: [{ itemId: 12, serialNumbers: ["RR-SERIAL-001"] }],
    },
  );
  assert.deepEqual(
    inventoryStocktakingCreateBodySchema.parse({
      warehouseId: "2",
      items: [{ productId: 4, actualQuantity: 1 }],
    }),
    { warehouseId: 2 },
  );
  assert.deepEqual(
    inventoryStocktakingItemsQuerySchema.parse({}),
    { page: 1, pageSize: 25, filter: "ALL" },
  );
  assert.equal(
    inventoryStocktakingItemsSaveBodySchema.safeParse({
      items: [
        { itemId: 4, actualQuantity: 1, version: 1 },
        { itemId: 4, actualQuantity: 2, version: 1 },
      ],
    }).success,
    false,
  );
  assert.equal(
    inventoryStocktakingStatusBodySchema.safeParse({
      status: "REJECTED",
      note: "",
    }).success,
    false,
  );
  assert.deepEqual(
    inventoryStocktakingStatusBodySchema.parse({
      status: "REJECTED",
      note: "Phiếu demo cũ",
    }),
    { status: "REJECTED", note: "Phiếu demo cũ" },
  );
});

test("inventory production module does not import workbench god barrels", async () => {
  const files = [
    "src/modules/inventory/controller/inventory-operations.controller.js",
    "src/modules/inventory/service/inventory-operations.service.js",
    "src/modules/inventory/service/inventory-query.service.js",
    "src/modules/inventory/service/inventory-allocation.service.js",
    "src/modules/inventory/service/inventory-stocktaking.service.js",
    "src/modules/inventory/service/inventory-faulty-product.service.js",
    "src/modules/inventory/repository/inventory.repository.js",
  ];
  for (const relativePath of files) {
    const source = await readFile(
      path.join(directory, "..", relativePath),
      "utf8",
    );
    assert.doesNotMatch(
      source,
      /modules\/workbench\/(?:service\/workbench\.service|repository\/workbench\.repository)\.js/,
      relativePath,
    );
  }
});
