import test from "node:test";
import assert from "node:assert/strict";
import { defineWorkflow } from "../src/shared/domain/workflow.js";

const workflow = defineWorkflow({ approve: { to: "APPROVED", from: ["PENDING"], roles: ["SUPERVISOR"] } });

test("workflow resolves an allowed transition", () => {
  assert.equal(workflow.resolve("approve", "PENDING", "SUPERVISOR"), "APPROVED");
});

test("workflow rejects an unknown action", () => {
  assert.throws(() => workflow.resolve("missing", "PENDING", "SUPERVISOR"), (error) => error.code === "UNKNOWN_WORKFLOW_ACTION");
});

test("workflow rejects a stale state", () => {
  assert.throws(() => workflow.resolve("approve", "APPROVED", "SUPERVISOR"), (error) => error.code === "INVALID_WORKFLOW_TRANSITION" && error.status === 409);
});

test("workflow rejects a forbidden role", () => {
  assert.throws(() => workflow.resolve("approve", "PENDING", "WAREHOUSE"), (error) => error.code === "WORKFLOW_ROLE_FORBIDDEN" && error.status === 403);
});
