import assert from "node:assert/strict";
import test from "node:test";
import { assertInventoryTransition } from "../src/modules/inventory-workflows/domain/inventory-workflows.policy.js";

test("internal transfer follows source approval, outbound, and inbound states", () => {
  assert.equal(assertInventoryTransition("transfer", "WAITING_SOURCE_SUPERVISOR", "WAITING_SOURCE_WAREHOUSE"), "WAITING_SOURCE_WAREHOUSE");
  assert.equal(assertInventoryTransition("transfer", "WAITING_SOURCE_WAREHOUSE", "IN_TRANSIT"), "IN_TRANSIT");
  assert.equal(assertInventoryTransition("transfer", "IN_TRANSIT", "COMPLETED"), "COMPLETED");
});

test("rejected source transfer is terminal while procurement can return to OPS", () => {
  assert.equal(assertInventoryTransition("transfer", "WAITING_SOURCE_SUPERVISOR", "REJECTED"), "REJECTED");
  assert.equal(assertInventoryTransition("procurement", "PENDING_SUPERVISOR_APPROVAL", "OPS_REVIEWING"), "OPS_REVIEWING");
  assert.equal(assertInventoryTransition("procurement", "OPS_REVIEWING", "WAITING_BOD_APPROVAL"), "WAITING_BOD_APPROVAL");
});

test("warehouse cannot receive a transfer before it is in transit", () => {
  assert.throws(
    () => assertInventoryTransition("transfer", "WAITING_SOURCE_WAREHOUSE", "COMPLETED"),
    (error) => error?.code === "INVALID_WORKFLOW_TRANSITION",
  );
});

