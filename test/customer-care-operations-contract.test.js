import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { customerCareOperations } from "../src/modules/customer-care/contract/customer-care-operations.contract.js";
import customerCareRouter from "../src/modules/customer-care/routes/customer-care-operations.route.js";
import {
  customerCareTicketCreateBodySchema,
} from "../src/modules/customer-care/validation/customer-care-operations.validation.js";
import {
  filterTicketsForRole,
} from "../src/modules/customer-care/domain/customer-care.policy.js";
import { ROLES } from "../src/shared/constants/roles.js";

const directory = path.dirname(fileURLToPath(import.meta.url));

function operations() {
  return [
    customerCareOperations.onlineOrders.list,
    customerCareOperations.onlineOrders.updateStatus,
    customerCareOperations.onlineOrders.updateDetails,
    customerCareOperations.customers.list,
    customerCareOperations.customers.create,
    customerCareOperations.customers.update,
    customerCareOperations.customers.history.get,
    customerCareOperations.tickets.list,
    customerCareOperations.tickets.create,
    customerCareOperations.tickets.updateStatus,
  ];
}

test("customer-care contract owns all ten characterized routes", () => {
  const list = operations();
  assert.equal(list.length, 10);
  assert.equal(
    new Set(list.map(({ operationId }) => operationId)).size,
    10,
  );
  assert.deepEqual(
    list
      .filter(({ response }) => response.status === 201)
      .map(({ operationId }) => operationId),
    [
      "customerCare.operations.customers.create",
      "customerCare.operations.tickets.create",
    ],
  );
});

test("customer-care router preserves auth and route order", () => {
  assert.equal(customerCareRouter.stack.length, 11);
  assert.equal(customerCareRouter.stack[0].route, undefined);
  assert.equal(
    customerCareRouter.stack[0].handle.name,
    "authMiddleware",
  );
  const actual = customerCareRouter.stack.slice(1).map((layer) =>
    `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`);
  const expected = operations().map(({ method, path: routePath }) =>
    `${method.toUpperCase()} ${routePath}`);
  assert.deepEqual(actual, expected);
});

test("customer-care schemas are manifest-compatible", () => {
  for (const operation of operations()) {
    assert.ok(operation.response.data.meta()?.id);
    assert.doesNotThrow(() =>
      z.toJSONSchema(operation.response.data));
    for (const schema of Object.values(operation.request || {})) {
      assert.ok(schema.meta()?.id);
      assert.doesNotThrow(() => z.toJSONSchema(schema));
    }
  }
});

test("POS customer ticket validation keeps required context", () => {
  const valid = customerCareTicketCreateBodySchema.parse({
    customerId: "8",
    posOrderId: "12",
    orderItemId: "19",
    productId: "4",
    type: "RETURN",
    reason: "Sản phẩm bị lỗi",
  });
  assert.equal(valid.customerId, 8);
  assert.throws(
    () => customerCareTicketCreateBodySchema.parse({
      posOrderId: 12,
      type: "GENERAL",
      reason: "Thiếu ngữ cảnh",
    }),
    /Customer is required|POS ticket type/,
  );
});

test("service staff sees every non-technical customer support request", () => {
  const visible = filterTicketsForRole(ROLES.CUSTOMER_SERVICE_STAFF, [
    { id: 1, type: "GENERAL" },
    { id: 2, type: "ORDER_SUPPORT" },
    { id: 3, type: "FEEDBACK" },
    { id: 4, type: "COMPLAINT" },
    { id: 5, type: "PRODUCT_FAULT" },
    { id: 6, type: "WARRANTY" },
  ]);

  assert.deepEqual(visible.map((ticket) => ticket.id), [1, 2, 3, 4]);
});

test("customer-care production module avoids workbench god barrels", async () => {
  const files = [
    "src/modules/customer-care/service/customer-care-operations.service.js",
    "src/modules/customer-care/service/online-order.service.js",
    "src/modules/customer-care/service/customer-profile.service.js",
    "src/modules/customer-care/service/customer-ticket.service.js",
    "src/modules/customer-care/repository/customer-care.repository.js",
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
