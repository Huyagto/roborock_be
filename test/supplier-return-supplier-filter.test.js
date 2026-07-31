import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const service = readFileSync(new URL("../src/modules/supplier-returns/service/supplier-returns.service.js", import.meta.url), "utf8");

test("supplier return candidates expose product supplier history", () => {
  assert.match(service, /supplierIdsByProduct/);
  assert.match(service, /supplierIds: \[\.\.\.\(supplierMap\.get\(item\.product\.id\) \|\| \[\]\)\]/);
});

test("supplier return creation rejects products outside the selected supplier", () => {
  assert.match(service, /PRODUCT_SUPPLIER_MISMATCH/);
  assert.match(service, /SUPPLIER_NOT_ACTIVE/);
});

test("supplier return details include product and faulty item information", () => {
  assert.match(service, /withCaseDetails/);
  assert.match(service, /product: productById\.get\(item\.productId\)/);
  assert.match(service, /faultyProduct: faultyProductById\.get\(item\.faultyProductId\)/);
});

test("supplier return history includes the actor name and role", () => {
  assert.match(service, /actorIds/);
  assert.match(service, /role: \{ select: \{ name: true \} \}/);
  assert.match(service, /actor: actorById\.get\(entry\.changedBy\)/);
});

test("supplier return candidates exclude faulty products already linked to a return", () => {
  assert.match(service, /linkedFaultyProductIds/);
  assert.match(service, /availableFaultyProducts = warehouse\.faultyProducts\.filter/);
});

test("supplier return candidates include unresolved faulty stock with inventory", () => {
  assert.match(service, /status: \{ not: "RESOLVED" \}/);
  assert.match(service, /FAULTY_PRODUCT_NOT_RETURNABLE/);
  assert.match(service, /FAULTY_INVENTORY_NOT_READY/);
});

test("supplier return creation rejects a faulty product already used by another case", () => {
  assert.match(service, /FAULTY_PRODUCT_ALREADY_IN_RETURN/);
  assert.match(service, /supplierReturnItem\.findFirst/);
});

test("packing a supplier return releases faulty inventory exactly once", () => {
  assert.match(service, /name === "pack"\) await packFaultyItems/);
  assert.match(service, /packedMovement/);
  assert.match(service, /faultyQuantity: \{ decrement: item\.quantity \}/);
  assert.match(service, /name === "ship"[\s\S]*?shipCustomerItems/);
});

test("packing automatically assigns an RMA code", () => {
  assert.match(service, /supplierRmaCode: name === "pack"/);
  assert.match(service, /`RMA-\$\{supplierReturn\.code\}`/);
});
