import assert from "node:assert/strict";
import test from "node:test";
import { EXTERNAL_REPAIR_DATA_MODELS, EXTERNAL_REPAIR_VISIBLE_STATUSES, assertExternalRepairSerial, resolveExternalRepairCustodyAction, resolveExternalRepairDecision, resolveWarehouseExternalRepairAction } from "../src/modules/after-sales/domain/external-repair.policy.js";

test("technical request is visible to supervisor only and never mutates inventory models", () => {
  const status = "WAITING_SUPERVISOR_REPAIR_APPROVAL";
  assert.equal(EXTERNAL_REPAIR_VISIBLE_STATUSES.STORE_SUPERVISOR.includes(status), true);
  assert.equal(EXTERNAL_REPAIR_VISIBLE_STATUSES.OPERATIONS_MANAGER.includes(status), false);
  assert.equal(EXTERNAL_REPAIR_VISIBLE_STATUSES.BOD.includes(status), false);
  assert.equal(EXTERNAL_REPAIR_VISIBLE_STATUSES.WAREHOUSE_STAFF.includes(status), false);
  assert.equal(EXTERNAL_REPAIR_DATA_MODELS.some((name) => /Inventory|ProductSerial|Supplier/.test(name)), false);
});

test("supervisor rejection returns the ticket to technical", () => {
  assert.equal(resolveExternalRepairDecision({ stage: "supervisor", role: "STORE_SUPERVISOR", status: "WAITING_SUPERVISOR_REPAIR_APPROVAL", approved: false }), "TECHNICAL_REPAIR_REVIEW_REQUIRED");
});

test("supervisor approval sends the repair directly to Technical handover", () => {
  const status = resolveExternalRepairDecision({ stage: "supervisor", role: "STORE_SUPERVISOR", status: "WAITING_SUPERVISOR_REPAIR_APPROVAL", approved: true });
  assert.equal(status, "WAITING_TECH_HANDOVER_TO_WAREHOUSE");
  assert.equal(EXTERNAL_REPAIR_VISIBLE_STATUSES.OPERATIONS_MANAGER.includes(status), false);
  assert.equal(EXTERNAL_REPAIR_VISIBLE_STATUSES.WAREHOUSE_STAFF.includes(status), false);
});

test("operations and BOD are not approval stages in the repair flow", () => {
  assert.throws(() => resolveExternalRepairDecision({ stage: "operations", role: "OPERATIONS_MANAGER", status: "WAITING_OPERATIONS_REPAIR_APPROVAL", approved: true }), (error) => error.code === "EXTERNAL_REPAIR_STAGE_INVALID");
  assert.throws(() => resolveExternalRepairDecision({ stage: "bod", role: "BOD", status: "WAITING_BOD_REPAIR_APPROVAL", approved: true }), (error) => error.code === "EXTERNAL_REPAIR_STAGE_INVALID");
});

test("Technical handover directly enables Warehouse repair-provider dispatch", () => {
  assert.equal(resolveExternalRepairCustodyAction("technicalHandover", { status: "WAITING_TECH_HANDOVER_TO_WAREHOUSE", externalRepair: {} }).to, "WAITING_WAREHOUSE_EXTERNAL_SEND");
  assert.equal(resolveExternalRepairCustodyAction("warehouseReceive", { status: "WAITING_WAREHOUSE_EXTERNAL_RECEIPT", externalRepair: {} }).to, "WAITING_WAREHOUSE_EXTERNAL_SEND");
});

test("warehouse repair-provider dispatch moves only to waiting external repair", () => {
  assert.deepEqual(resolveWarehouseExternalRepairAction("send", { status: "WAITING_WAREHOUSE_EXTERNAL_SEND", externalRepair: {} }), { retry: false, nextStatus: "WAITING_EXTERNAL_REPAIR" });
  assert.deepEqual(resolveWarehouseExternalRepairAction("send", { status: "WAITING_WAREHOUSE_EXTERNAL_RECEIPT", externalRepair: {} }), { retry: false, nextStatus: "WAITING_EXTERNAL_REPAIR" });
});

test("every repair custody handoff must scan the same product serial", () => {
  assert.equal(assertExternalRepairSerial({ expectedSerialNumber: "RR-S8-001", receivedSerialNumber: "RR-S8-001" }), "RR-S8-001");
  assert.throws(() => assertExternalRepairSerial({ expectedSerialNumber: "RR-S8-001", receivedSerialNumber: "RR-S8-002" }), (error) => error.code === "PRODUCT_SERIAL_MISMATCH");
  assert.throws(() => assertExternalRepairSerial({ expectedSerialNumber: "", receivedSerialNumber: "RR-S8-001" }), (error) => error.code === "PRODUCT_SERIAL_MISSING");
});

test("warehouse return moves to customer pickup without stock receipt", () => {
  assert.deepEqual(resolveWarehouseExternalRepairAction("return", { status: "WAITING_EXTERNAL_REPAIR", externalRepair: {} }), { retry: false, nextStatus: "WAITING_CUSTOMER_PICKUP" });
  assert.equal(EXTERNAL_REPAIR_DATA_MODELS.includes("InventoryTransaction"), false);
});

test("warehouse delivery completes the ticket without stock movement", () => {
  assert.deepEqual(resolveWarehouseExternalRepairAction("deliver", { status: "WAITING_CUSTOMER_PICKUP", externalRepair: {} }), { retry: false, nextStatus: "COMPLETED" });
});

test("wrong role and wrong status are rejected", () => {
  assert.throws(() => resolveExternalRepairDecision({ stage: "supervisor", role: "OPERATIONS_MANAGER", status: "WAITING_SUPERVISOR_REPAIR_APPROVAL", approved: true }), (error) => error.status === 403);
  assert.throws(() => resolveWarehouseExternalRepairAction("send", { status: "WAITING_OPERATIONS_REPAIR_APPROVAL", externalRepair: {} }), (error) => error.status === 409);
});

test("repeated warehouse confirmation is idempotent", () => {
  assert.deepEqual(resolveWarehouseExternalRepairAction("send", { status: "WAITING_EXTERNAL_REPAIR", externalRepair: { sentExternalAt: new Date() } }), { retry: true, nextStatus: "WAITING_EXTERNAL_REPAIR" });
  assert.deepEqual(resolveWarehouseExternalRepairAction("return", { status: "WAITING_CUSTOMER_PICKUP", externalRepair: { returnedFromExternalAt: new Date() } }), { retry: true, nextStatus: "WAITING_CUSTOMER_PICKUP" });
  assert.deepEqual(resolveWarehouseExternalRepairAction("deliver", { status: "COMPLETED", externalRepair: { deliveredToCustomerAt: new Date() } }), { retry: true, nextStatus: "COMPLETED" });
});
