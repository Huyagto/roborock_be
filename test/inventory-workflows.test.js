import test from "node:test";
import assert from "node:assert/strict";
import { assertInventoryTransition } from "../src/modules/inventory-workflows/domain/inventory-workflows.policy.js";

test("transfer must dispatch before receiving", () => {
  assert.throws(() => assertInventoryTransition("transfer", "APPROVED", "COMPLETED"), (error) => error.status === 409);
  assert.equal(assertInventoryTransition("transfer", "SOURCE_WAREHOUSE_PICKING", "DISPATCHED"), "DISPATCHED");
  assert.equal(assertInventoryTransition("transfer", "APPROVED", "CANCELLED"), "CANCELLED");
});
test("stocktaking requires review before confirmation and posting", () => {
  assert.throws(() => assertInventoryTransition("stocktaking", "SUBMITTED", "CONFIRMED"), (error) => error.status === 409);
  assert.equal(assertInventoryTransition("stocktaking", "SUBMITTED", "STORE_REVIEWING"), "STORE_REVIEWING");
  assert.equal(assertInventoryTransition("stocktaking", "CONFIRMED", "POSTED"), "POSTED");
});
test("procurement requires BOD approval before completion", () => assert.throws(() => assertInventoryTransition("procurement", "WAITING_BOD_APPROVAL", "COMPLETED"), (error) => error.code === "INVALID_WORKFLOW_TRANSITION"));
test("BOD approval creates a PO and cannot post inventory directly", () => assert.throws(() => assertInventoryTransition("procurement", "BOD_APPROVED", "COMPLETED"), (error) => error.code === "INVALID_WORKFLOW_TRANSITION"));
