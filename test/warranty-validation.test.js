import assert from "node:assert/strict";
import test from "node:test";

import { chatMessageSchema } from "../src/modules/chat/validation/chat.validation.js";
import { inspectionSchema, replacementIssueSchema } from "../src/modules/after-sales/validation/after-sales.validation.js";
import { actionSchema as supplierReturnActionSchema } from "../src/modules/supplier-returns/validation/supplier-returns.validation.js";

test("chat messages require an explicit session and accept an anonymous access token", () => {
  assert.equal(chatMessageSchema.safeParse({ message: "hello" }).success, false);
  assert.equal(chatMessageSchema.safeParse({ sessionId: "session-id", sessionAccessToken: "a".repeat(43), message: "hello" }).success, true);
});

test("inspection rejects fault and checklist values outside the controlled catalogs", () => {
  const base = { inspectionChecklist: ["Nguồn điện"], selectedFaultCodes: ["Không lên nguồn"], causeCode: "MANUFACTURER_DEFECT", result: "WARRANTY_ELIGIBLE", inspectionNote: "Không thể khởi động" };
  assert.equal(inspectionSchema.safeParse(base).success, true);
  assert.equal(inspectionSchema.safeParse({ ...base, selectedFaultCodes: ["CUSTOM_ARBITRARY_FAULT"] }).success, false);
  assert.equal(inspectionSchema.safeParse({ ...base, inspectionChecklist: ["CUSTOM_ARBITRARY_CHECK"] }).success, false);
  assert.equal(inspectionSchema.safeParse({ ...base, causeCode: "CUSTOM_ARBITRARY_CAUSE" }).success, false);
});

test("replacement inventory issue requires the approved warehouse and a new device code", () => {
  assert.equal(replacementIssueSchema.safeParse({}).success, false);
  assert.equal(replacementIssueSchema.safeParse({ warehouseId: 1 }).success, false);
  assert.equal(replacementIssueSchema.safeParse({ warehouseId: 1, replacementSerialNumber: "RR-NEW-001" }).success, true);
});

test("supplier settlements identify exactly one company or customer-owned source", () => {
  const base = { type: "REPLACEMENT", quantity: 1, amount: 0 };
  assert.equal(supplierReturnActionSchema.safeParse({ settlements: [{ ...base, customerProductHoldingId: 1 }] }).success, true);
  assert.equal(supplierReturnActionSchema.safeParse({ settlements: [{ ...base, faultyProductId: 1, customerProductHoldingId: 1 }] }).success, false);
  assert.equal(supplierReturnActionSchema.safeParse({ settlements: [base] }).success, false);
});
