import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { transfersOperations } from "../src/modules/transfers/contract/transfers-operations.contract.js";
import transfersRouter from "../src/modules/transfers/routes/transfers-operations.route.js";
import {
  transferCreateBodySchema,
  transferStatusBodySchema,
} from "../src/modules/transfers/validation/transfers-operations.validation.js";

const directory = path.dirname(fileURLToPath(import.meta.url));

const expectedOperations = Object.freeze([
  ["transfers.operations.list", "GET", "/workbench/transfers", 200],
  [
    "transfers.operations.getById",
    "GET",
    "/workbench/transfers/:id",
    200,
  ],
  [
    "transfers.operations.receiverOptions.list",
    "GET",
    "/workbench/transfers/:id/receiver-options",
    200,
  ],
  [
    "transfers.operations.receiver.assign",
    "PATCH",
    "/workbench/transfers/:id/assign-receiver",
    200,
  ],
  [
    "transfers.operations.create",
    "POST",
    "/workbench/transfers",
    201,
  ],
  [
    "transfers.operations.updateStatus",
    "PATCH",
    "/workbench/transfers/:id/status",
    200,
  ],
  [
    "transfers.operations.discrepancies.resolve",
    "POST",
    "/workbench/transfers/:id/discrepancies/:discrepancyId/resolve",
    200,
  ],
]);

function operationList() {
  return [
    transfersOperations.list,
    transfersOperations.getById,
    transfersOperations.receiverOptions.list,
    transfersOperations.receiver.assign,
    transfersOperations.create,
    transfersOperations.updateStatus,
    transfersOperations.discrepancies.resolve,
  ];
}

test("transfers contract preserves all seven workbench URLs", () => {
  assert.deepEqual(
    operationList().map((operation) => [
      operation.operationId,
      operation.method.toUpperCase(),
      operation.path,
      operation.response.status,
    ]),
    expectedOperations,
  );
  assert.equal(
    new Set(operationList().map(({ operationId }) => operationId)).size,
    7,
  );
});

test("transfers router keeps global auth first and controller last", () => {
  assert.equal(transfersRouter.stack.length, 8);
  assert.equal(transfersRouter.stack[0].route, undefined);
  assert.equal(
    transfersRouter.stack[0].handle.name,
    "authMiddleware",
  );

  const routes = transfersRouter.stack.slice(1).map((layer) => ({
    method: Object.keys(layer.route.methods)[0].toUpperCase(),
    path: layer.route.path,
    controller: layer.route.stack.at(-1).handle.name,
  }));

  assert.deepEqual(
    routes.map(({ method, path: routePath }) => [method, routePath]),
    expectedOperations.map(([, method, routePath]) => [
      method,
      routePath,
    ]),
  );
  assert.deepEqual(
    routes.map(({ controller }) => controller),
    [
      "listTransfers",
      "getTransferDetail",
      "listTransferReceiverOptions",
      "assignTransferReceiver",
      "createTransfer",
      "updateTransferStatus",
      "resolveTransferDiscrepancy",
    ],
  );
});

test("transfers validation preserves create and rejection behavior", () => {
  const created = transferCreateBodySchema.parse({
    fromWarehouseId: "2",
    toWarehouseId: "7",
    items: [{ productId: "11", quantity: "3" }],
  });
  assert.deepEqual(created, {
    fromWarehouseId: 2,
    toWarehouseId: 7,
    items: [{ productId: 11, quantity: 3 }],
  });
  assert.equal(
    transferStatusBodySchema.safeParse({
      status: "REJECTED",
      note: "No",
    }).success,
    false,
  );
  assert.equal(
    transferStatusBodySchema.safeParse({
      status: "REJECTED",
      note: "Insufficient physical stock",
    }).success,
    true,
  );
});

test("transfers module does not depend on workbench god barrels", async () => {
  const files = [
    "src/modules/transfers/controller/transfers-operations.controller.js",
    "src/modules/transfers/service/transfers-operations.service.js",
    "src/modules/transfers/repository/transfers.repository.js",
    "src/modules/transfers/repository/transfer-assignment.repository.js",
    "src/modules/transfers/repository/transfer-workflow.repository.js",
    "src/modules/transfers/repository/transfer-discrepancy.repository.js",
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
