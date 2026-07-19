import assert from "node:assert/strict";
import test from "node:test";
import { buildDeviceCode, isDeviceCodeForItem, listDeviceUnits } from "../src/shared/domain/device-code.js";

test("one order item creates one stable device code per purchased unit", () => {
  const units = listDeviceUnits("ONLINE", { id: 42, quantity: 2 });

  assert.deepEqual(units, [
    { unitIndex: 1, deviceCode: "DEV-ONL-000042-01" },
    { unitIndex: 2, deviceCode: "DEV-ONL-000042-02" },
  ]);
  assert.deepEqual(listDeviceUnits("ONLINE", { id: 42, quantity: 2 }), units);
});

test("online and POS device codes cannot collide", () => {
  assert.equal(buildDeviceCode("ONLINE", 7, 0), "DEV-ONL-000007-01");
  assert.equal(buildDeviceCode("POS", 7, 0), "DEV-POS-000007-01");
});

test("device code must belong to the selected order item and quantity", () => {
  const item = { id: 15, quantity: 2 };

  assert.equal(isDeviceCodeForItem("DEV-POS-000015-01", "POS", item), true);
  assert.equal(isDeviceCodeForItem("DEV-POS-000015-02", "POS", item), true);
  assert.equal(isDeviceCodeForItem("DEV-POS-000015-03", "POS", item), false);
  assert.equal(isDeviceCodeForItem("DEV-ONL-000015-01", "POS", item), false);
});
