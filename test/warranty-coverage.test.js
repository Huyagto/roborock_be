import test from "node:test";
import assert from "node:assert/strict";
import { buildWarrantyCoverage } from "../src/modules/after-sales/domain/warranty-coverage.js";

test("warranty coverage follows Roborock Vietnam component periods", () => {
  const purchaseAt = new Date("2026-01-01T00:00:00.000Z");
  const coverage = buildWarrantyCoverage(purchaseAt, 24, new Date("2026-01-10T00:00:00.000Z"));
  assert.equal(coverage.exchange.status, "ACTIVE");
  assert.equal(coverage.exchange.expiresAt.toISOString(), "2026-01-16T00:00:00.000Z");
  assert.equal(coverage.mainDevice.expiresAt.toISOString(), "2028-01-01T00:00:00.000Z");
  assert.equal(coverage.battery.expiresAt.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(coverage.accessory.expiresAt.toISOString(), "2026-07-01T00:00:00.000Z");
});

test("exchange expires independently from device warranty", () => {
  const coverage = buildWarrantyCoverage(new Date("2026-01-01T00:00:00.000Z"), 24, new Date("2026-02-01T00:00:00.000Z"));
  assert.equal(coverage.exchange.status, "EXPIRED");
  assert.equal(coverage.mainDevice.status, "ACTIVE");
});

test("zero warranty months is preserved as not covered", () => {
  const coverage = buildWarrantyCoverage(new Date("2026-01-01T00:00:00.000Z"), 0);
  assert.equal(coverage.mainDevice.months, 0);
  assert.equal(coverage.mainDevice.expiresAt, null);
  assert.equal(coverage.mainDevice.status, "NOT_COVERED");
});
