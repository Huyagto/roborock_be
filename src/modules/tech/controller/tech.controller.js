import * as service from "@/modules/tech/service/tech.service.js";
import wrap from "@/shared/controllers/success-handler.js";

const listDiagnostics = wrap("Diagnostics retrieved successfully", (req) => service.listDiagnostics(req.user.id));
const saveDiagnostic = wrap("Diagnostic saved successfully", (req) => service.saveDiagnostic(req.user.id, req.validated));
const escalateCase = wrap("Technical case escalated successfully", (req) => service.escalateCase(req.user.id, req.validated));
const listDiagnosticEvidence = wrap("Diagnostic evidence retrieved successfully", (req) => service.listDiagnosticEvidence(req.user.id, req.params.id));
const uploadDiagnosticEvidence = wrap("Diagnostic evidence uploaded successfully", (req) => service.uploadDiagnosticEvidence(req.user.id, req.params.id, req.files), 201);
const deleteDiagnosticEvidence = wrap("Diagnostic evidence deleted successfully", (req) => service.deleteDiagnosticEvidence(req.user.id, req.params.id, req.params.assetId));

export default { listDiagnostics, saveDiagnostic, escalateCase, listDiagnosticEvidence, uploadDiagnosticEvidence, deleteDiagnosticEvidence };
