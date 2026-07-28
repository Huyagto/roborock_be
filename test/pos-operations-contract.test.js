import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { posOperations } from "../src/modules/pos/contract/pos-operations.contract.js";
import posRouter from "../src/modules/pos/routes/pos-operations.route.js";
import {
  posInvoiceExportQuerySchema,
  posSaleCreateBodySchema,
} from "../src/modules/pos/validation/pos-operations.validation.js";

const directory = path.dirname(fileURLToPath(import.meta.url));

function operations() {
  return [
    posOperations.orders.list,
    posOperations.sales.create,
    posOperations.orders.updateStatus,
    posOperations.orders.cancel,
    posOperations.orders.invoice.get,
    posOperations.orders.invoice.export,
  ];
}

test("POS contract owns all six characterized workbench routes", () => {
  const list = operations();
  assert.equal(list.length, 6);
  assert.equal(
    new Set(list.map(({ operationId }) => operationId)).size,
    6,
  );
  assert.deepEqual(
    list.map(({ method, path: routePath }) =>
      `${method.toUpperCase()} ${routePath}`),
    [
      "GET /workbench/pos-orders",
      "POST /workbench/pos-sales",
      "PATCH /workbench/pos-orders/:id/status",
      "POST /workbench/pos-orders/:id/cancel",
      "GET /workbench/pos-orders/:id/invoice",
      "GET /workbench/pos-orders/:id/invoice-export",
    ],
  );
});

test("POS router preserves auth and route order", () => {
  assert.equal(posRouter.stack.length, 7);
  assert.equal(posRouter.stack[0].route, undefined);
  assert.equal(posRouter.stack[0].handle.name, "authMiddleware");

  const actual = posRouter.stack.slice(1).map((layer) =>
    `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`);
  const expected = operations().map(({ method, path: routePath }) =>
    `${method.toUpperCase()} ${routePath}`);
  assert.deepEqual(actual, expected);
});

test("POS contracts expose manifest-compatible schemas", () => {
  for (const operation of operations()) {
    assert.ok(operation.response.data.meta()?.id);
    assert.doesNotThrow(() =>
      z.toJSONSchema(operation.response.data));
    for (const schema of Object.values(operation.request || {})) {
      assert.ok(schema.meta()?.id);
      assert.doesNotThrow(() => z.toJSONSchema(schema));
    }
  }
  assert.equal(
    posOperations.orders.invoice.export.response.envelope,
    "raw",
  );
});

test("POS validation preserves sale and invoice defaults", () => {
  const sale = posSaleCreateBodySchema.parse({
    branchId: "3",
    paymentMethod: "CASH",
    items: [{ productId: "7", quantity: "2" }],
  });
  assert.equal(sale.branchId, 3);
  assert.equal(sale.items[0].productId, 7);
  assert.equal(sale.markAsPaid, true);
  assert.deepEqual(
    posInvoiceExportQuerySchema.parse({}),
    { format: "pdf" },
  );
});

test("POS production module avoids workbench god barrels", async () => {
  const files = [
    "src/modules/pos/service/pos-operations.service.js",
    "src/modules/pos/service/pos-order.service.js",
    "src/modules/pos/service/pos-invoice.service.js",
    "src/modules/pos/repository/pos.repository.js",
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
