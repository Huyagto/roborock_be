import assert from "node:assert/strict";
import test from "node:test";
import purchaseOrderWorkflow from "../src/modules/purchase-orders/domain/purchase-order.workflow.js";
import supplierReturnWorkflow from "../src/modules/supplier-returns/domain/supplier-return.workflow.js";

function isRoleForbidden(error) {
  return error?.status === 403 && error?.code === "WORKFLOW_ROLE_FORBIDDEN";
}

test("OPS cannot perform BOD purchase-order decisions", () => {
  assert.throws(() => purchaseOrderWorkflow.resolve("send", "DRAFT", "OPERATIONS_MANAGER"), isRoleForbidden);
  assert.throws(() => purchaseOrderWorkflow.resolve("confirm", "SENT_TO_SUPPLIER", "OPERATIONS_MANAGER"), isRoleForbidden);
  assert.throws(() => purchaseOrderWorkflow.resolve("reject", "SENT_TO_SUPPLIER", "OPERATIONS_MANAGER"), isRoleForbidden);
  assert.throws(() => purchaseOrderWorkflow.resolve("cancel", "DRAFT", "OPERATIONS_MANAGER"), isRoleForbidden);
});

test("BOD owns supplier decisions while OPS can only track purchase-order delay", () => {
  assert.equal(purchaseOrderWorkflow.resolve("send", "DRAFT", "BOD"), "SENT_TO_SUPPLIER");
  assert.equal(purchaseOrderWorkflow.resolve("confirm", "SENT_TO_SUPPLIER", "BOD"), "SUPPLIER_CONFIRMED");
  assert.equal(purchaseOrderWorkflow.resolve("delay", "SENT_TO_SUPPLIER", "OPERATIONS_MANAGER"), "DELAYED");
  assert.throws(() => purchaseOrderWorkflow.resolve("delay", "SENT_TO_SUPPLIER", "BOD"), isRoleForbidden);
});

test("BOD approval and OPS supplier-return settlement stay separated", () => {
  assert.equal(supplierReturnWorkflow.resolve("bod-approve", "WAITING_BOD_APPROVAL", "BOD"), "BOD_APPROVED");
  assert.throws(() => supplierReturnWorkflow.resolve("bod-approve", "WAITING_BOD_APPROVAL", "OPERATIONS_MANAGER"), isRoleForbidden);
  assert.equal(supplierReturnWorkflow.resolve("settle", "SUPPLIER_RECEIVED", "OPERATIONS_MANAGER"), "SETTLED");
  assert.throws(() => supplierReturnWorkflow.resolve("settle", "SUPPLIER_RECEIVED", "BOD"), isRoleForbidden);
});

test("supplier return passes Warehouse, Supervisor, OPS, then BOD", () => {
  assert.equal(supplierReturnWorkflow.resolve("submit", "DRAFT", "WAREHOUSE_STAFF"), "WAITING_SUPERVISOR_APPROVAL");
  assert.equal(supplierReturnWorkflow.resolve("supervisor-approve", "WAITING_SUPERVISOR_APPROVAL", "STORE_SUPERVISOR"), "SUBMITTED_TO_OPS");
  assert.equal(supplierReturnWorkflow.resolve("ops-review", "SUBMITTED_TO_OPS", "OPERATIONS_MANAGER"), "OPS_REVIEWING");
  assert.equal(supplierReturnWorkflow.resolve("submit-bod", "OPS_REVIEWING", "OPERATIONS_MANAGER"), "WAITING_BOD_APPROVAL");
  assert.equal(supplierReturnWorkflow.resolve("bod-approve", "WAITING_BOD_APPROVAL", "BOD"), "BOD_APPROVED");
  assert.equal(supplierReturnWorkflow.resolve("pack", "BOD_APPROVED", "WAREHOUSE_STAFF"), "PACKED");
  assert.throws(() => supplierReturnWorkflow.resolve("supervisor-approve", "WAITING_SUPERVISOR_APPROVAL", "OPERATIONS_MANAGER"), isRoleForbidden);
  assert.throws(() => supplierReturnWorkflow.resolve("submit-bod", "OPS_REVIEWING", "STORE_SUPERVISOR"), isRoleForbidden);
});
