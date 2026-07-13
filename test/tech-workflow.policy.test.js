import assert from "node:assert/strict";
import test from "node:test";
import { canTransitionFaultyProduct } from "../src/modules/tech/domain/tech-workflow.policy.js";

test("technical staff follows the faulty product workflow", () => {
  assert.equal(canTransitionFaultyProduct({ roleName: "TECHNICAL_STAFF", fromStatus: "PENDING", toStatus: "REPAIRING" }), true);
  assert.equal(canTransitionFaultyProduct({ roleName: "TECHNICAL_STAFF", fromStatus: "REPAIRING", toStatus: "RESOLVED" }), true);
});

test("technical staff cannot dispose stock or skip from warranty to resolved", () => {
  assert.equal(canTransitionFaultyProduct({ roleName: "TECHNICAL_STAFF", fromStatus: "PENDING", toStatus: "DISPOSAL" }), false);
  assert.equal(canTransitionFaultyProduct({ roleName: "TECHNICAL_STAFF", fromStatus: "WARRANTY", toStatus: "RESOLVED" }), false);
});

test("only BOD can confirm physical destruction after disposal approval", () => {
  assert.equal(canTransitionFaultyProduct({ roleName: "STORE_SUPERVISOR", fromStatus: "DISPOSAL", toStatus: "DESTROYED" }), false);
  assert.equal(canTransitionFaultyProduct({ roleName: "BOD", fromStatus: "DISPOSAL", toStatus: "DESTROYED" }), true);
});
