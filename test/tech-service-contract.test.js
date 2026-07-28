import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/tech/service/tech.service.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function faultyProduct(overrides = {}) {
  return {
    id: 31,
    quantity: 1,
    reason: "Wheel error",
    status: "PENDING",
    createdAt: "2026-01-01T00:00:00.000Z",
    resolvedAt: null,
    warehouse: {
      id: 8,
      name: "Warehouse A",
      branch: { id: 4, name: "District 1" },
    },
    product: { id: 3, name: "Robot", sku: "RR-3", thumbnail: null },
    reporter: { id: 7, fullName: "Reporter" },
    resolver: null,
    ...overrides,
  };
}

async function loadTechService({
  prisma,
  assertFaultyProductTransition = () => undefined,
  recordAudit = async () => undefined,
} = {}) {
  return loadModuleWithMocks(servicePath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/audit/audit.service.js": { recordAudit },
    "@/shared/constants/roles.js": {
      ROLES: {
        TECHNICAL_STAFF: "TECHNICAL_STAFF",
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
      },
    },
    "@/shared/access/operational-scope.js": {
      deriveOperationalBranchIds: () => [4],
      findOperationalUserScope: async () => ({ id: 9 }),
    },
    "@/config/cloudinary.js": {
      uploadImage: async () => "https://example.test/evidence.png",
      uploadVideo: async () => "https://example.test/evidence.mp4",
      cloudinary: { uploader: { destroy: async () => undefined } },
    },
    "@/modules/tech/domain/tech-workflow.policy.js": {
      assertFaultyProductTransition,
    },
  });
}

test("diagnostic listing remains restricted to the technician branch and maps metadata", async () => {
  let query;
  const service = await loadTechService({
    prisma: {
      diagnosticResult: {
        findMany: async (input) => {
          query = toPlain(input);
          return [
            {
              id: 11,
              faultyProductId: 31,
              technicianId: 9,
              issue: "Wheel error",
              status: "COMPLETED",
              createdAt: "2026-01-01T00:00:00.000Z",
              actionTaken: JSON.stringify({
                inspectionResult: "Motor needs replacement",
                classification: "TECHNICAL_ERROR",
                recommendation: "REPLACE",
                evidenceUrls: ["https://example.test/evidence.png"],
              }),
              technician: { id: 9, fullName: "Tech", email: "tech@example.test" },
              faultyProduct: faultyProduct(),
            },
          ];
        },
      },
    },
  });

  const diagnostics = await service.listDiagnostics(9);

  assert.deepEqual(query.where, {
    faultyProduct: { warehouse: { branchId: { in: [4] } } },
  });
  assert.equal(diagnostics[0].classification, "TECHNICAL_ERROR");
  assert.equal(diagnostics[0].recommendation, "REPLACE");
  assert.deepEqual(toPlain(diagnostics[0].evidenceUrls), [
    "https://example.test/evidence.png",
  ]);
});

test("saving a diagnostic validates the transition and updates the faulty product atomically", async () => {
  const transitions = [];
  const auditCalls = [];
  const createCalls = [];
  const statusUpdates = [];
  const currentFaultyProduct = faultyProduct();
  const service = await loadTechService({
    prisma: {
      faultyProduct: {
        findFirst: async () => currentFaultyProduct,
        findUnique: async () =>
          faultyProduct({ status: "REPAIRING", resolvedAt: null }),
      },
      diagnosticResult: {},
      $transaction: async (callback) =>
        callback({
          diagnosticResult: {
            create: async (query) => {
              createCalls.push(toPlain(query));
              return {
                id: 71,
                ...query.data,
                createdAt: "2026-01-02T00:00:00.000Z",
                technician: { id: 9, fullName: "Tech", email: "tech@example.test" },
                faultyProduct: currentFaultyProduct,
              };
            },
          },
          faultyProduct: {
            update: async (query) => statusUpdates.push(toPlain(query)),
          },
        }),
    },
    assertFaultyProductTransition: (input) => transitions.push(toPlain(input)),
    recordAudit: async (input) => auditCalls.push(toPlain(input)),
  });

  const result = await service.saveDiagnostic(9, {
    faultyProductId: 31,
    issue: "Wheel error",
    inspectionResult: "Motor needs replacement",
    classification: "TECHNICAL_ERROR",
    recommendation: "REPLACE",
    faultyStatus: "REPAIRING",
  });

  assert.deepEqual(transitions, [
    {
      roleName: "TECHNICAL_STAFF",
      fromStatus: "PENDING",
      toStatus: "REPAIRING",
    },
  ]);
  assert.equal(JSON.parse(createCalls[0].data.actionTaken).recommendation, "REPLACE");
  assert.deepEqual(statusUpdates, [
    {
      where: { id: 31 },
      data: {
        status: "REPAIRING",
        resolvedBy: null,
        resolvedAt: null,
      },
    },
  ]);
  assert.equal(result.diagnostic.id, 71);
  assert.equal(result.faultyProduct.status, "REPAIRING");
  assert.equal(auditCalls[0].action, "diagnostic.save");
});

test("evidence upload persists the asset and merges its URL into diagnostic metadata", async () => {
  const diagnosticUpdates = [];
  const auditCalls = [];
  const service = await loadTechService({
    prisma: {
      diagnosticResult: {
        findFirst: async () => ({
          id: 11,
          faultyProductId: 31,
          issue: "Wheel error",
          actionTaken: JSON.stringify({
            inspectionResult: "Initial inspection",
            evidenceUrls: ["https://example.test/old.png"],
          }),
          faultyProduct: { id: 31, warehouse: { branchId: 4 } },
        }),
        update: async (query) => diagnosticUpdates.push(toPlain(query)),
      },
      mediaAsset: {
        create: async () => ({
          id: 91,
          cloudinaryUrl: "https://example.test/evidence.png",
        }),
      },
    },
    recordAudit: async (input) => auditCalls.push(toPlain(input)),
  });

  const assets = await service.uploadDiagnosticEvidence(9, 11, [
    {
      mimetype: "image/png",
      buffer: Buffer.from("image"),
      originalname: "evidence.png",
      size: 5,
    },
  ]);

  assert.equal(assets[0].id, 91);
  assert.deepEqual(
    JSON.parse(diagnosticUpdates[0].data.actionTaken).evidenceUrls,
    ["https://example.test/old.png", "https://example.test/evidence.png"],
  );
  assert.equal(auditCalls[0].action, "diagnostic.evidence.upload");
});
