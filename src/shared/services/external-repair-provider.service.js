import crypto from "node:crypto";

const MOCK_PROVIDER = Object.freeze({
  code: "ROBOCARE_MOCK",
  name: "Trung tâm sửa chữa RoboCare (mô phỏng)",
});

function mockReference(prefix, seed) {
  const digest = crypto.createHash("sha256").update(String(seed)).digest("hex").slice(0, 10).toUpperCase();
  return `${prefix}-${digest}`;
}

async function requestExternalRepairQuote({ caseId, productId, serialNumber, description }) {
  const estimatedCost = 350_000 + (Number(productId || 0) % 5) * 100_000;
  return {
    providerCode: MOCK_PROVIDER.code,
    providerName: MOCK_PROVIDER.name,
    quoteId: mockReference("QUOTE", `${caseId}:${serialNumber}:${description}`),
    estimatedCost,
    currency: "VND",
    status: "QUOTED",
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

async function createExternalRepairJob({ caseId, caseCode, serialNumber, description }) {
  const acceptedAt = new Date();
  return {
    providerCode: MOCK_PROVIDER.code,
    providerName: MOCK_PROVIDER.name,
    jobId: mockReference("REPAIR", `${caseId}:${caseCode}:${serialNumber}`),
    status: "ACCEPTED",
    acceptedAt: acceptedAt.toISOString(),
    estimatedCompletionAt: new Date(acceptedAt.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString(),
    description,
  };
}

async function completeExternalRepairJob({ jobId, result, actualRepairCost }) {
  return {
    providerCode: MOCK_PROVIDER.code,
    jobId,
    status: "COMPLETED",
    result,
    actualRepairCost: actualRepairCost ?? null,
    completedAt: new Date().toISOString(),
  };
}

export {
  MOCK_PROVIDER,
  completeExternalRepairJob,
  createExternalRepairJob,
  requestExternalRepairQuote,
};
