const ISSUE_CLASSIFICATIONS = new Set(["USER_ERROR", "TECHNICAL_ERROR", "MANUFACTURER_ERROR"]);
const HANDLING_RECOMMENDATIONS = new Set(["REPAIR", "REPLACE", "SEND_VENDOR", "WARRANTY_REJECTED"]);
const FAULTY_STATUSES = new Set(["PENDING", "REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"]);

function normalizeString(value) {
  if (value == null) return "";
  return String(value).trim();
}

function normalizeEvidenceUrls(value) {
  const rawItems = Array.isArray(value)
    ? value
    : normalizeString(value)
      .split(/\r?\n|,/)
      .map((item) => item.trim());

  return rawItems.filter(Boolean).slice(0, 10);
}

function parseDiagnosticMeta(actionTaken) {
  if (!actionTaken) return {};

  try {
    const parsed = JSON.parse(actionTaken);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return { inspectionResult: actionTaken };
  }
}

function buildDiagnosticMeta(payload = {}) {
  return JSON.stringify({
    summary: normalizeString(payload.summary || payload.inspectionResult || payload.actionTaken),
    inspectionResult: normalizeString(payload.inspectionResult || payload.actionTaken),
    classification: ISSUE_CLASSIFICATIONS.has(payload.classification) ? payload.classification : null,
    recommendation: HANDLING_RECOMMENDATIONS.has(payload.recommendation) ? payload.recommendation : null,
    evidenceUrls: normalizeEvidenceUrls(payload.evidenceUrls),
    inspectionFormCode: normalizeString(payload.inspectionFormCode),
    escalationTarget: normalizeString(payload.escalationTarget),
    escalationNote: normalizeString(payload.escalationNote),
    faultyStatus: FAULTY_STATUSES.has(payload.faultyStatus) ? payload.faultyStatus : null,
  });
}

function mapFaultyProduct(item) {
  if (!item) return null;

  return {
    id: item.id,
    quantity: item.quantity,
    reason: item.reason,
    status: item.status,
    createdAt: item.createdAt,
    resolvedAt: item.resolvedAt,
    warehouse: item.warehouse,
    product: item.product,
    reporter: item.reporter,
    resolver: item.resolver,
  };
}

function mapDiagnostic(item) {
  const meta = parseDiagnosticMeta(item.actionTaken);
  return {
    id: item.id,
    faultyProductId: item.faultyProductId,
    technicianId: item.technicianId,
    issue: item.issue,
    status: item.status,
    createdAt: item.createdAt,
    actionTaken: item.actionTaken,
    inspectionResult: normalizeString(meta.inspectionResult || meta.summary || item.actionTaken),
    classification: normalizeString(meta.classification),
    recommendation: normalizeString(meta.recommendation),
    evidenceUrls: normalizeEvidenceUrls(meta.evidenceUrls),
    inspectionFormCode: normalizeString(meta.inspectionFormCode),
    escalationTarget: normalizeString(meta.escalationTarget),
    escalationNote: normalizeString(meta.escalationNote),
    faultyStatus: normalizeString(meta.faultyStatus),
    technician: item.technician,
    faultyProduct: item.faultyProduct
      ? {
          id: item.faultyProduct.id,
          reason: item.faultyProduct.reason,
          status: item.faultyProduct.status,
          createdAt: item.faultyProduct.createdAt,
          resolvedAt: item.faultyProduct.resolvedAt,
          warehouse: item.faultyProduct.warehouse,
          product: item.faultyProduct.product,
          reporter: item.faultyProduct.reporter,
          resolver: item.faultyProduct.resolver,
        }
      : null,
  };
}

export {
  buildDiagnosticMeta,
  mapDiagnostic,
  mapFaultyProduct,
  normalizeEvidenceUrls,
  normalizeString,
  parseDiagnosticMeta,
};
