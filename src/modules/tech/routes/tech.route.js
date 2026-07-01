import express from "express";
import controller from "@/modules/tech/controller/tech.controller.js";
import { authMiddleware, mediaUpload, requirePermission } from "@/middleware/index.js";

const router = express.Router();
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

// Actually, "repair.read" is a known permission for Tech/Service roles in this project.
router.get("/appointments", canAll("repair.read"), controller.listAppointments);
router.get("/diagnostics", canAll("repair.read"), controller.listDiagnostics);
router.post("/diagnostics", canAll("repair.diagnose"), controller.saveDiagnostic);
router.post("/escalations", canAll("repair.update"), controller.escalateCase);
router.get("/parts", canAll("repair.part.read"), controller.listParts);
router.get("/diagnostics/:id/evidence", canAll("repair.media.read"), controller.listDiagnosticEvidence);
router.post("/diagnostics/:id/evidence", canAll("repair.media.create"), mediaUpload.array("files", 10), controller.uploadDiagnosticEvidence);
router.delete("/diagnostics/:id/evidence/:assetId", canAll("repair.media.delete"), controller.deleteDiagnosticEvidence);

export default router;
