import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const routes = readFileSync(new URL("../src/modules/after-sales/routes/after-sales.route.js", import.meta.url), "utf8");
const service = readFileSync(new URL("../src/modules/after-sales/service/after-sales-warranty.service.js", import.meta.url), "utf8");
const directory = path.dirname(fileURLToPath(import.meta.url));
const clientTicketServicePath = path.join(directory, "../src/modules/client/service/client-ticket.service.js");

async function loadClientTicketService(prisma) {
  return loadModuleWithMocks(clientTicketServicePath, {
    "@/config/prisma.js": { default: prisma },
    "@/config/cloudinary.js": {
      uploadImage: async () => "https://example.test/image",
      uploadVideo: async () => "https://example.test/video",
    },
    "@/shared/constants/roles.js": {
      ROLES: { CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF", TECHNICAL_STAFF: "TECHNICAL_STAFF" },
    },
    "@/modules/client/service/client-location.service.js": {
      resolveNearestBranchForCustomerTicket: async () => null,
    },
    "@/config/env.js": { default: {} },
    "@/shared/services/openai.service.js": { analyzeSupportMessageWithOpenAI: async () => null },
    "@/modules/client/service/client-service.helpers.js": {
      normalizeText: (value) => String(value || "").toLowerCase(),
      toNumber: (value) => (value == null ? 0 : Number(value)),
    },
  });
}

test("customers cannot upload evidence to warranty cases", async () => {
  let createdAssets = 0;
  const ticketService = await loadClientTicketService({
    customerTicket: {
      findFirst: async () => ({
        id: 12,
        customerId: 7,
        branchId: 2,
        orderId: 15,
        productId: 4,
        type: "WARRANTY",
      }),
    },
    mediaAsset: {
      create: async () => {
        createdAssets += 1;
        return {};
      },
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
