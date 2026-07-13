import test from "node:test";
import assert from "node:assert/strict";
import afterSales from "../src/modules/after-sales/domain/after-sales.workflow.js";
import purchaseOrder from "../src/modules/purchase-orders/domain/purchase-order.workflow.js";
import shortage from "../src/modules/stock-replenishment/domain/shortage.workflow.js";
import supplierReturn from "../src/modules/supplier-returns/domain/supplier-return.workflow.js";

const cases = [
  [shortage, "store-approve", "WAITING_STORE_APPROVAL", "STORE_SUPERVISOR", "STORE_APPROVED"],
  [purchaseOrder, "confirm", "SENT_TO_SUPPLIER", "OPERATIONS_MANAGER", "SUPPLIER_CONFIRMED"],
  [afterSales, "inspect", "PRODUCT_RECEIVED", "TECHNICAL_STAFF", "INSPECTING"],
  [supplierReturn, "bod-approve", "WAITING_BOD_APPROVAL", "BOD", "BOD_APPROVED"],
];

for (const [workflow, action, from, role, to] of cases) {
  test(`${action}: ${from} -> ${to}`, () => assert.equal(workflow.resolve(action, from, role), to));
}

test("warehouse cannot approve its own shortage", () => {
  assert.throws(() => shortage.resolve("store-approve", "WAITING_STORE_APPROVAL", "WAREHOUSE_STAFF"), (error) => error.status === 403);
});

test("goods cannot ship before supplier return is packed", () => {
  assert.throws(() => supplierReturn.resolve("ship", "BOD_APPROVED", "WAREHOUSE_STAFF"), (error) => error.code === "INVALID_WORKFLOW_TRANSITION");
});

test("purchase order cannot close before full receiving", () => {
  assert.throws(() => purchaseOrder.resolve("close", "PARTIALLY_RECEIVED", "OPERATIONS_MANAGER"), (error) => error.status === 409);
});

test("only BOD can approve an exceptional customer return", () => {
  assert.equal(afterSales.resolve("approve-return", "INSPECTING", "BOD"), "RETURN_APPROVED");
  assert.throws(() => afterSales.resolve("approve-return", "INSPECTING", "STORE_SUPERVISOR"), (error) => error.status === 403);
});

test("approved return cannot complete before refund processing", () => {
  assert.throws(
    () => afterSales.resolve("complete", "RETURN_APPROVED", "STORE_SUPERVISOR"),
    (error) => error.code === "INVALID_WORKFLOW_TRANSITION",
  );
});

test("warehouse can receive a supplier replacement while settlement remains partial", () => {
  assert.equal(supplierReturn.resolve("receive-replacement", "PARTIALLY_SETTLED", "WAREHOUSE_STAFF"), "SETTLED");
});
