import assert from "node:assert/strict";
import test from "node:test";

import {
  buildWarrantyCoverage,
  resolveMainDeviceWarrantyMonths,
} from "../src/modules/after-sales/domain/warranty-coverage.js";

test("purchase-time warranty policy wins over a later product policy", () => {
  assert.equal(resolveMainDeviceWarrantyMonths(24, 36), 24);
  assert.equal(resolveMainDeviceWarrantyMonths(0, 24), 0);
  assert.equal(resolveMainDeviceWarrantyMonths(null, 36), 36);
});

test("a zero-month purchased policy remains uncovered", () => {
  const coverage = buildWarrantyCoverage(new Date("2026-01-01T00:00:00.000Z"), 0, new Date("2026-01-02T00:00:00.000Z"));

  assert.equal(coverage.mainDevice.months, 0);
  assert.equal(coverage.mainDevice.status, "NOT_COVERED");
});
