import assert from "node:assert/strict";
<<<<<<< HEAD
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const routeSource = fs.readFileSync(
  path.join(directory, "../src/modules/workbench/routes/workbench.route.js"),
  "utf8",
);

test("analytics permission can read online orders for revenue reports", () => {
  assert.match(
    routeSource,
    /router\.get\(\s*"\/online-orders",\s*canAny\("online_order\.read", "analytics\.read"\)/s,
=======
import test from "node:test";
import {
  customerCareOperations,
} from "../src/modules/customer-care/contract/customer-care-operations.contract.js";

test("analytics permission can read online orders for revenue reports", () => {
  assert.equal(
    customerCareOperations.onlineOrders.list.auth,
    "permissions:online_order.read|analytics.read",
>>>>>>> giahuy
  );
});

test("analytics permission does not grant online order updates", () => {
<<<<<<< HEAD
  assert.match(
    routeSource,
    /router\.patch\(\s*"\/online-orders\/:id\/status",\s*canAll\("online_order\.update"\)/s,
  );
  assert.match(
    routeSource,
    /router\.patch\(\s*"\/online-orders\/:id\/details",\s*canAll\("online_order\.update"\)/s,
=======
  assert.equal(
    customerCareOperations.onlineOrders.updateStatus.auth,
    "permission:online_order.update",
  );
  assert.equal(
    customerCareOperations.onlineOrders.updateDetails.auth,
    "permission:online_order.update",
>>>>>>> giahuy
  );
});
