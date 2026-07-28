import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const routes = readFileSync(new URL("../src/modules/after-sales/routes/after-sales.route.js", import.meta.url), "utf8");
const service = readFileSync(new URL("../src/modules/after-sales/service/after-sales-warranty.service.js", import.meta.url), "utf8");
const directory = path.dirname(fileURLToPath(import.meta.url));
const supportAttachmentServicePath = path.join(
  directory,
  "../src/modules/support/service/tickets/support-ticket-attachment.service.js",
);

async function loadSupportAttachmentService({
  createTicketMediaAsset,
  findScopedCustomerTicket,
}) {
  return loadModuleWithMocks(supportAttachmentServicePath, {
    "../../repository/support-attachment.repository.js": {
      createTicketMediaAsset,
      findScopedCustomerTicket,
      listTicketMediaAssets: async () => [],
    },
    "../../ports/support-integrations.ports.js": {
      supportIntegrations: {
        uploadImage: async () => "https://example.test/image",
        uploadVideo: async () => "https://example.test/video",
      },
    },
  });
}

test("customers cannot upload evidence to warranty cases", async () => {
  let createdAssets = 0;
  const ticketService = await loadSupportAttachmentService({
    findScopedCustomerTicket: async () => ({
      id: 12,
      customerId: 7,
      branchId: 2,
      orderId: 15,
      productId: 4,
      type: "WARRANTY",
    }),
    createTicketMediaAsset: async () => {
      createdAssets += 1;
      return {};
    },
  });

  assert.doesNotMatch(routes, /my-cases\/:id\/evidence/);
  await assert.rejects(
    () => ticketService.uploadCustomerTicketAttachments(7, 12, [{ mimetype: "image/png", buffer: Buffer.from("test") }]),
    (error) => error?.code === "WARRANTY_EVIDENCE_READ_ONLY",
  );
  assert.equal(createdAssets, 0);
});

test("only Technical receipt flow uploads warranty evidence images", () => {
  assert.match(routes, /cases\/:id\/evidence\/image", requireAnyPermission\("warranty\.inspect"\)/);
  assert.match(routes, /cases\/:id\/warranty\/receive", requireAnyPermission\("warranty\.inspect"\)/);
  assert.doesNotMatch(routes, /cases\/:id\/warranty\/receive"[^\n]+"warranty\.receive"/);
  assert.match(service, /async function receiveWarrantyProduct[\s\S]+?warrantyActor\(userId, id, \[ROLES\.TECHNICAL_STAFF\]\)/);
  assert.match(service, /warrantyActor\(userId, id, \[ROLES\.TECHNICAL_STAFF\]\)/);
  assert.match(service, /RECEIPT_EVIDENCE_WINDOW_CLOSED/);
  assert.match(service, /type: "RECEIPT_PHOTO"/);
});

test("product receipt keeps uploaded evidence as handover images", () => {
  assert.match(service, /tx\.afterSalesEvidence\.findMany/);
  assert.match(service, /receiptEvidence\.map\(\(item\) => item\.url\)/);
  assert.match(service, /RECEIPT_EVIDENCE_REQUIRED/);
  assert.match(service, /handoverImages,/);
});

test("Technical can recover a missing receipt image for an inspection already started", () => {
  assert.match(service, /isMissingEvidenceRecovery/);
  assert.match(service, /\["TECH_INSPECTING", "INSPECTING"\]/);
  assert.match(service, /current\.evidence\?\.some\(\(item\) => item\.type === "RECEIPT_PHOTO"\)/);
});
