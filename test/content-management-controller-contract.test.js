import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const controllerPath = path.join(
  directory,
  "../src/modules/content-management/controller/content-management.controller.js",
);

function toPlainData(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadController(service) {
  const responses = [];
  const controller = await loadModuleWithMocks(controllerPath, {
    "@/modules/content-management/service/content-management.service.js": service,
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responses.push({ status, message, data });
        return data;
      },
    },
  });
  return { controller, responses };
}

test("createProduct forwards validated data and actor metadata with a created response", async () => {
  const calls = [];
  const { controller, responses } = await loadController({
    createProduct: async (...args) => {
      calls.push(args);
      return { id: 31, name: "S8" };
    },
  });
  const nextCalls = [];

  await controller.createProduct({
    validated: { name: "S8", sku: "S8-ULTRA" },
    user: { id: 7, role: "ADMIN" },
    ip: "127.0.0.1",
  }, {}, (error) => nextCalls.push(error));

  assert.deepEqual(toPlainData(calls), [[
    { name: "S8", sku: "S8-ULTRA" },
    { userId: 7, roleCode: "ADMIN", ipAddress: "127.0.0.1" },
  ]]);
  assert.deepEqual(toPlainData(responses), [{
    status: 201,
    message: "Product created successfully",
    data: { id: 31, name: "S8" },
  }]);
  assert.deepEqual(nextCalls, []);
});

test("createProductImage keeps the uploaded file separate from validated fields", async () => {
  const calls = [];
  const { controller, responses } = await loadController({
    createProductImage: async (...args) => {
      calls.push(args);
      return { id: 12, url: "/uploads/s8.png" };
    },
  });
  const upload = { originalname: "s8.png" };

  await controller.createProductImage({
    params: { productId: "31" },
    validated: { alt: "S8" },
    file: upload,
    user: { id: 7, role: "ADMIN" },
    ip: "127.0.0.1",
  }, {}, () => undefined);

  assert.deepEqual(toPlainData(calls), [[
    "31",
    { alt: "S8" },
    upload,
    { userId: 7, roleCode: "ADMIN", ipAddress: "127.0.0.1" },
  ]]);
  assert.equal(responses[0].status, 201);
  assert.equal(responses[0].data.id, 12);
});
