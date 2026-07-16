import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classifyCustomerLookup, normalizeVietnamesePhone, normalizeWalkInEmail } from "../src/modules/after-sales/domain/walk-in-repair.js";
import { walkInCreateSchema } from "../src/modules/after-sales/validation/after-sales.validation.js";

const serviceSource = readFileSync(new URL("../src/modules/after-sales/service/after-sales.service.js", import.meta.url), "utf8");

test("walk-in email lookup is lowercase exact input", () => {
  assert.equal(normalizeWalkInEmail("  Customer@GMAIL.com "), "customer@gmail.com");
  assert.deepEqual(classifyCustomerLookup(" Customer@GMAIL.com "), { type: "email", value: "customer@gmail.com" });
});

test("walk-in phone lookup normalizes local and +84 formats to one exact value", () => {
  assert.equal(normalizeVietnamesePhone("0901 234 567"), "0901234567");
  assert.equal(normalizeVietnamesePhone("+84-901-234-567"), "0901234567");
  assert.equal(normalizeVietnamesePhone("84.901.234.567"), "0901234567");
});

test("partial phone and fuzzy customer input are rejected", () => {
  assert.equal(normalizeVietnamesePhone("090123"), null);
  assert.throws(() => classifyCustomerLookup("customer"), (error) => error.code === "CUSTOMER_LOOKUP_INVALID");
});

test("walk-in payload ignores branch and actor routing supplied by frontend", () => {
  const parsed = walkInCreateSchema.parse({ customerId: 12, orderId: 20, orderItemId: 30, productId: 4, requestedQuantity: 1, issueCategory: "Dock", reason: "Dock không hoạt động", receivedCondition: "Ngoại quan nguyên vẹn", receivedAccessories: [], confirmedBringToBranch: true, branchId: 999, assignedBranchId: 999, createdById: 999 });
  assert.equal(parsed.branchId, undefined);
  assert.equal(parsed.assignedBranchId, undefined);
  assert.equal(parsed.createdById, undefined);
});

test("walk-in service routes by Technical branch while retaining purchase branch", () => {
  assert.match(serviceSource, /branchId = isWalkIn \? Number\(payload\.__assignedBranchId\) : order\.branchId/);
  assert.match(serviceSource, /purchaseBranchId/);
  assert.match(serviceSource, /source: isWalkIn \? "TECHNICAL_WALK_IN"/);
  assert.match(serviceSource, /initialStatus = isWalkIn \? "PRODUCT_RECEIVED"/);
});

test("walk-in order lookup uses the selected customer and contains no Technical branch filter", () => {
  const start = serviceSource.indexOf("async function listWalkInCustomerOrders");
  const end = serviceSource.indexOf("function afterSalesVisibility", start);
  const implementation = serviceSource.slice(start, end);
  assert.match(implementation, /customerId: customer\.id, status: "DELIVERED"/);
  assert.match(implementation, /customerId: customer\.id, status: "COMPLETED"/);
  assert.doesNotMatch(implementation, /branchId:/);
});

test("creating walk-in repair does not perform an inventory mutation", () => {
  const start = serviceSource.indexOf("async function createWalkInRepair");
  const end = serviceSource.indexOf("async function createSelf", start);
  const implementation = serviceSource.slice(start, end);
  assert.doesNotMatch(implementation, /inventory|faultyProduct|productSerial/i);
});
