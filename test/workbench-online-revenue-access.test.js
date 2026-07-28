import assert from "node:assert/strict";
import test from "node:test";
import {
  customerCareOperations,
} from "../src/modules/customer-care/contract/customer-care-operations.contract.js";

test("analytics permission can read online orders for revenue reports", () => {
  assert.equal(
    customerCareOperations.onlineOrders.list.auth,
    "permissions:online_order.read|analytics.read",
  );
});

test("analytics permission does not grant online order updates", () => {
  assert.equal(
    customerCareOperations.onlineOrders.updateStatus.auth,
    "permission:online_order.update",
  );
  assert.equal(
    customerCareOperations.onlineOrders.updateDetails.auth,
    "permission:online_order.update",
  );
});
