import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../src/modules/chat/service/chat-support-flow.service.js", import.meta.url), "utf8");
const afterSalesService = readFileSync(new URL("../src/modules/after-sales/service/after-sales-creation.service.js", import.meta.url), "utf8");
const warrantyStart = source.indexOf('if (session.conversationType === "WARRANTY")');
const warrantyFlow = source.slice(warrantyStart);

test("warranty chatbot asks for a device code after product selection", () => {
  const productStep = warrantyFlow.indexOf('session.flowStep === "PRODUCT"');
  const deviceTransition = warrantyFlow.indexOf('updateFlow(session, "DEVICE"', productStep);
  const deviceStep = warrantyFlow.indexOf('session.flowStep === "DEVICE"', deviceTransition);
  const issueTransition = warrantyFlow.indexOf('updateFlow(session, "ISSUE"', deviceStep);

  assert.ok(productStep >= 0);
  assert.ok(deviceTransition > productStep);
  assert.ok(deviceStep > deviceTransition);
  assert.ok(issueTransition > deviceStep);
  assert.match(warrantyFlow, /Mã thiết bị: \$\{selectedDevice\.deviceCode\}/);
});

test("warranty chatbot submits the selected value as deviceCode", () => {
  assert.match(warrantyFlow, /deviceCode: state\.serialNumber \|\| undefined/);
});

test("online warranty creation waits for Technical device verification", () => {
  assert.match(afterSalesService, /serialVerified: isWalkIn/);
  assert.doesNotMatch(afterSalesService, /isWalkIn \|\| serialVerified/);
});
