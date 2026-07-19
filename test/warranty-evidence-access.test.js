import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const routes = readFileSync(new URL("../src/modules/after-sales/routes/after-sales.route.js", import.meta.url), "utf8");
const service = readFileSync(new URL("../src/modules/after-sales/service/after-sales.service.js", import.meta.url), "utf8");
const clientService = readFileSync(new URL("../src/modules/client/service/client.service.js", import.meta.url), "utf8");

test("customers cannot upload evidence to warranty cases", () => {
  assert.doesNotMatch(routes, /my-cases\/:id\/evidence/);
  assert.match(clientService, /ticket\.type === "WARRANTY"/);
  assert.match(clientService, /WARRANTY_EVIDENCE_READ_ONLY/);
});

test("only Technical receipt flow uploads warranty evidence images", () => {
  assert.match(routes, /cases\/:id\/evidence\/image", requireAnyPermission\("warranty\.inspect"\)/);
  assert.match(service, /warrantyActor\(userId, id, \[ROLES\.TECHNICAL_STAFF\]\)/);
  assert.match(service, /RECEIPT_EVIDENCE_WINDOW_CLOSED/);
  assert.match(service, /type: "RECEIPT_PHOTO"/);
});
