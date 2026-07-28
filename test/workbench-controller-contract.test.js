import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const controllerPath = path.join(
  directory,
  "../src/modules/workbench-core/controller/workbench-core.controller.js",
);
const transfersControllerPath = path.join(
  directory,
  "../src/modules/transfers/controller/transfers-operations.controller.js",
);

async function loadWorkbenchController(service) {
  return loadModuleWithMocks(controllerPath, {
    "@/modules/workbench-core/service/workbench-core.service.js": service,
    "@/shared/responses/normalize-operational-response.js": {
      normalizeWorkbenchResponseData: (data) => ({ normalized: data }),
    },
    "@/shared/responses/success.js": {
      default: (res, status, message, data) => {
        res.calls.push({ status, message, data });
        return { status, message, data };
      },
    },
  });
}

async function loadTransfersController(service) {
  return loadModuleWithMocks(transfersControllerPath, {
    "@/modules/transfers/service/transfers-operations.service.js":
      service,
    "@/shared/responses/normalize-operational-response.js": {
      normalizeWorkbenchResponseData: (data) => ({
        normalized: data,
      }),
    },
    "@/shared/responses/success.js": {
      default: (res, status, message, data) => {
        res.calls.push({ status, message, data });
        return { status, message, data };
      },
    },
  });
}

function response() {
  return { calls: [] };
}

test("transfer creation preserves the validated payload and returns a created response", async () => {
  const calls = [];
  const controller = await loadTransfersController({
    createTransferRequest: async (...args) => {
      calls.push(args);
      return { id: 44, status: "PENDING" };
    },
  });
  const res = response();

  const result = await controller.createTransfer(
    { user: { id: 9 }, validated: { toBranchId: 4, items: [{ productId: 8 }] } },
    res,
    () => assert.fail("next must not be called"),
  );

  assert.deepEqual(calls, [[9, { toBranchId: 4, items: [{ productId: 8 }] }]]);
  assert.deepEqual(res.calls, [
    {
      status: 201,
      message: "Transfer created successfully",
      data: { normalized: { id: 44, status: "PENDING" } },
    },
  ]);
  assert.equal(result.status, 201);
});

test("transfer detail failures are passed to Express error handling", async () => {
  const failure = new Error("not permitted");
  const controller = await loadTransfersController({
    getTransferDetail: async () => {
      throw failure;
    },
  });
  const res = response();
  let receivedError;

  await controller.getTransferDetail(
    { user: { id: 9 }, params: { id: "44" } },
    res,
    (error) => {
      receivedError = error;
    },
  );

  assert.equal(receivedError, failure);
  assert.deepEqual(res.calls, []);
});

test("notification listing forwards the raw query while retaining the authenticated user", async () => {
  const calls = [];
  const controller = await loadWorkbenchController({
    listNotifications: async (...args) => {
      calls.push(args);
      return [{ id: 4, isRead: false }];
    },
  });
  const res = response();

  await controller.listNotifications(
    { user: { id: 9 }, query: { unread: "true", page: "2" } },
    res,
    () => assert.fail("next must not be called"),
  );

  assert.deepEqual(calls, [[9, { unread: "true", page: "2" }]]);
  assert.equal(res.calls[0].status, 200);
  assert.deepEqual(res.calls[0].data, {
    normalized: [{ id: 4, isRead: false }],
  });
});
