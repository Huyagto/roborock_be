import assert from "node:assert/strict";
import test from "node:test";
import { assertInventoryTransition } from "../src/modules/inventory-workflows/domain/inventory-workflows.policy.js";
import {
  transferStatusBodySchema as transferStatusUpdateSchema,
} from "../src/modules/transfers/validation/transfers-operations.validation.js";

test("internal transfer follows source approval, outbound, and inbound states", () => {
  assert.equal(assertInventoryTransition("transfer", "WAITING_SOURCE_SUPERVISOR", "WAITING_SOURCE_WAREHOUSE"), "WAITING_SOURCE_WAREHOUSE");
  assert.equal(assertInventoryTransition("transfer", "WAITING_SOURCE_WAREHOUSE", "IN_TRANSIT"), "IN_TRANSIT");
  assert.equal(assertInventoryTransition("transfer", "IN_TRANSIT", "DESTINATION_RECEIVING"), "DESTINATION_RECEIVING");
  assert.equal(assertInventoryTransition("transfer", "DESTINATION_RECEIVING", "COMPLETED"), "COMPLETED");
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

test("warehouse cannot complete an in-transit transfer before supervisor assignment", () => {
  assert.throws(
    () => assertInventoryTransition("transfer", "IN_TRANSIT", "COMPLETED"),
    (error) => error?.code === "INVALID_WORKFLOW_TRANSITION",
  );
});

test("transfer rejection, receipt issue, and physical movements require evidence", () => {
  assert.equal(transferStatusUpdateSchema.safeParse({ status: "REJECTED", note: "   " }).success, false);
  assert.equal(transferStatusUpdateSchema.safeParse({ status: "DISCREPANCY_REPORTED", issueType: "MISSING_ITEMS", note: "" }).success, false);
  assert.equal(transferStatusUpdateSchema.safeParse({ status: "REJECTED", note: "Không đủ tồn thực tế" }).success, true);
  assert.equal(transferStatusUpdateSchema.safeParse({ status: "DISCREPANCY_REPORTED", issueType: "DAMAGED_ITEMS", note: "Thùng hàng bị móp" }).success, false);
  assert.equal(transferStatusUpdateSchema.safeParse({ status: "DISCREPANCY_REPORTED", issueType: "DAMAGED_ITEMS", note: "Thùng hàng bị móp", evidenceUrl: "https://example.test/receipt.jpg" }).success, true);
  assert.equal(transferStatusUpdateSchema.safeParse({ status: "DISPATCHED" }).success, false);
  assert.equal(transferStatusUpdateSchema.safeParse({ status: "DISPATCHED", evidenceUrl: "https://example.test/dispatch.jpg" }).success, true);
});

