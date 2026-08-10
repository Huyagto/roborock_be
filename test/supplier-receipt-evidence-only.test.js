import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const service = readFileSync(
  new URL("../src/modules/purchase-orders/service/purchase-orders.service.js", import.meta.url),
  "utf8",
);
const validation = readFileSync(
  new URL("../src/modules/purchase-orders/validation/purchase-orders.validation.js", import.meta.url),
  "utf8",
);

test("supplier goods receipt requires evidence without collecting device serials", () => {
  assert.match(service, /item\.type === "RECEIPT_PHOTO"/);
  assert.match(service, /code: "INVENTORY_EVIDENCE_REQUIRED"/);
  assert.doesNotMatch(service, /syncReceiptSerials/);
  assert.doesNotMatch(service, /payload\.items.*serialNumbers/);
  assert.doesNotMatch(validation, /serialNumbers/);
});