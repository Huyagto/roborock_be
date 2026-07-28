import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { procurementOperations } from "../src/modules/procurement/contract/procurement-operations.contract.js";
import procurementRouter from "../src/modules/procurement/routes/procurement-operations.route.js";
import {
  procurementStatusBodySchema,
} from "../src/modules/procurement/validation/procurement-operations.validation.js";

const directory = path.dirname(fileURLToPath(import.meta.url));

function operations() {
  return [
    procurementOperations.requests.list,
    procurementOperations.requests.getById,
    procurementOperations.requests.create,
    procurementOperations.approvalHistory.list,
    procurementOperations.requests.updateStatus,
    procurementOperations.requests.sourceOptions,
    procurementOperations.requests.createInternalTransfer,
  ];
}

test("procurement contract owns all seven characterized routes", () => {
  const list = operations();
  assert.equal(list.length, 7);
  assert.equal(
    new Set(list.map(({ operationId }) => operationId)).size,
    7,
  );
  assert.deepEqual(
    list
      .filter(({ response }) => response.status === 201)
      .map(({ operationId }) => operationId),
    [
      "procurement.operations.requests.create",
      "procurement.operations.requests.internalTransfer.create",
    ],
  );
});

test("procurement router preserves auth and route order", () => {
  assert.equal(procurementRouter.stack.length, 8);
  assert.equal(procurementRouter.stack[0].route, undefined);
  assert.equal(
    procurementRouter.stack[0].handle.name,
    "authMiddleware",
  );
  const actual = procurementRouter.stack.slice(1).map((layer) =>
    `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`);
  const expected = operations().map(({ method, path: routePath }) =>
    `${method.toUpperCase()} ${routePath}`);
  assert.deepEqual(actual, expected);
});

test("procurement rejection keeps its required reason", () => {
  assert.equal(
    procurementStatusBodySchema.safeParse({
      status: "REJECTED",
    }).success,
    false,
  );
  assert.deepEqual(
    procurementStatusBodySchema.parse({
      status: "REJECTED",
      rejectionReason: "Không đủ ngân sách",
    }),
    {
      status: "REJECTED",
      rejectionReason: "Không đủ ngân sách",
      shortageRequestIds: [],
    },
  );
});

test("procurement production services avoid workbench god barrels", async () => {
  const files = [
    "src/modules/procurement/service/procurement-operations.service.js",
    "src/modules/procurement/service/procurement-request.service.js",
    "src/modules/procurement/service/procurement-sourcing.service.js",
    "src/modules/procurement/repository/procurement.repository.js",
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
