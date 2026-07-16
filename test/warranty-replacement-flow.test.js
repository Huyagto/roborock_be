import assert from "node:assert/strict";
import test from "node:test";
import { REPLACEMENT_INVENTORY_MOVEMENTS, assertSupervisorReplacementDecision, assertWarehouseReplacementIssue, canWarehouseSeeReplacementTask, shouldCreateWarehouseReplacementTask } from "../src/modules/after-sales/domain/warranty-replacement.policy.js";

const inspected = { status: "WAITING_REPLACEMENT_APPROVAL", inspectionResult: "WARRANTY_ELIGIBLE", inspectedAt: new Date(), productId: 1 };
const approved = { ...inspected, status: "REPLACEMENT_APPROVED", approvedBy: 10, approvedAt: new Date() };

test("technical request waits for supervisor and creates no warehouse task", () => {
  assert.equal(shouldCreateWarehouseReplacementTask("TECHNICAL_REQUESTED"), false);
  assert.equal(canWarehouseSeeReplacementTask({ afterSalesCaseId: 1, status: "PENDING", afterSalesCase: inspected }), false);
});

test("branch supervisor approval activates exactly the warehouse phase", () => {
  assert.doesNotThrow(() => assertSupervisorReplacementDecision(inspected, "STORE_SUPERVISOR"));
  assert.equal(shouldCreateWarehouseReplacementTask("SUPERVISOR_APPROVED"), true);
  assert.equal(canWarehouseSeeReplacementTask({ afterSalesCaseId: 1, status: "PENDING", afterSalesCase: approved }), true);
});

test("supervisor rejection returns to technical and creates no warehouse task", () => {
  assert.equal(shouldCreateWarehouseReplacementTask("SUPERVISOR_REJECTED"), false);
  assert.throws(() => assertWarehouseReplacementIssue({ ...inspected, status: "TECH_RECHECK_REQUIRED" }), (error) => error.code === "REPLACEMENT_NOT_APPROVED");
});

test("warehouse direct API call before approval is rejected", () => {
  assert.throws(() => assertWarehouseReplacementIssue(inspected), (error) => error.status === 409 && error.code === "REPLACEMENT_NOT_APPROVED");
});

test("successful replacement requires one inbound-faulty and one outbound-replacement movement", () => {
  assert.deepEqual(REPLACEMENT_INVENTORY_MOVEMENTS, ["CUSTOMER_RETURN_RECEIPT", "WARRANTY_REPLACEMENT_OUT"]);
  assert.deepEqual(assertWarehouseReplacementIssue(approved), { retry: false });
});

test("completed replacement retries are recognized as idempotent", () => {
  assert.deepEqual(assertWarehouseReplacementIssue({ status: "COMPLETED", resolutionType: "REPLACEMENT" }), { retry: true });
});
