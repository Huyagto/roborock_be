import assert from "node:assert/strict";
import test from "node:test";
import { WARRANTY_FAULT_CODES, WARRANTY_INSPECTION_CHECKS, canStartInspection, resolveInspectionStatus } from "../src/modules/after-sales/domain/warranty-workflow.policy.js";

test("technical cannot inspect before physical receipt and matching device code", () => {
  assert.equal(canStartInspection({ status: "WAITING_FOR_PRODUCT", serialVerification: "PENDING" }), false);
  assert.equal(canStartInspection({ status: "PRODUCT_RECEIVED", serialVerification: "MISMATCH" }), false);
  assert.equal(canStartInspection({ status: "PRODUCT_RECEIVED", serialVerification: "MATCHED" }), true);
  assert.equal(canStartInspection({ status: "TECH_RECHECK_REQUIRED", serialVerification: "MATCHED" }), true);
  assert.equal(canStartInspection({ status: "TECH_RECHECK_REQUIRED", serialVerification: "MISMATCH" }), false);
});

test("technical inspection uses controlled checklist and fault catalogs", () => {
  assert.ok(WARRANTY_INSPECTION_CHECKS.includes("Nguồn điện"));
  assert.ok(WARRANTY_FAULT_CODES.includes("Không lên nguồn"));
  assert.equal(new Set(WARRANTY_INSPECTION_CHECKS).size, WARRANTY_INSPECTION_CHECKS.length);
  assert.equal(new Set(WARRANTY_FAULT_CODES).size, WARRANTY_FAULT_CODES.length);
});

test("no fault and rejected warranty return the customer product", () => {
  assert.equal(resolveInspectionStatus({ result: "NO_FAULT_FOUND", warrantyStatus: "ACTIVE", causeCode: "NO_FAULT_FOUND" }), "READY_TO_RETURN");
  assert.equal(resolveInspectionStatus({ result: "WARRANTY_REJECTED", warrantyStatus: "ACTIVE", selectedFaultCodes: ["Hư hỏng ngoại quan"], causeCode: "CUSTOMER_DAMAGE" }), "READY_TO_RETURN");
});

test("valid warranty fault waits for replacement approval", () => {
  assert.equal(resolveInspectionStatus({ result: "WARRANTY_ELIGIBLE", warrantyStatus: "ACTIVE", selectedFaultCodes: ["Không lên nguồn"], causeCode: "MANUFACTURER_DEFECT" }), "WAITING_REPLACEMENT_APPROVAL");
  assert.throws(() => resolveInspectionStatus({ result: "WARRANTY_ELIGIBLE", warrantyStatus: "EXPIRED", selectedFaultCodes: ["Không lên nguồn"], causeCode: "MANUFACTURER_DEFECT" }));
  assert.throws(() => resolveInspectionStatus({ result: "WARRANTY_ELIGIBLE", warrantyStatus: "ACTIVE", selectedFaultCodes: ["Hư hỏng ngoại quan"], causeCode: "CUSTOMER_DAMAGE" }));
});

test("expired product can only enter customer-consent supplier flow", () => {
  assert.equal(resolveInspectionStatus({ result: "OUT_OF_WARRANTY_SUPPLIER_RETURN", warrantyStatus: "EXPIRED", selectedFaultCodes: ["Motor không hoạt động"], causeCode: "OUT_OF_WARRANTY" }), "WAITING_CUSTOMER_SUPPLIER_CONFIRMATION");
  assert.throws(() => resolveInspectionStatus({ result: "OUT_OF_WARRANTY_SUPPLIER_RETURN", warrantyStatus: "ACTIVE", selectedFaultCodes: ["Motor không hoạt động"], causeCode: "OUT_OF_WARRANTY" }));
});

test("expired product can enter paid external repair preparation", () => {
  assert.equal(resolveInspectionStatus({ result: "OUT_OF_WARRANTY_PAID_REPAIR", warrantyStatus: "EXPIRED", selectedFaultCodes: ["Motor không hoạt động"], causeCode: "OUT_OF_WARRANTY" }), "TECHNICAL_REPAIR_REVIEW_REQUIRED");
  assert.throws(() => resolveInspectionStatus({ result: "OUT_OF_WARRANTY_PAID_REPAIR", warrantyStatus: "ACTIVE", selectedFaultCodes: ["Motor không hoạt động"], causeCode: "OUT_OF_WARRANTY" }));
});
