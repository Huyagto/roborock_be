import express from "express";
import controller from "@/modules/tech/controller/tech.controller.js";
import { authMiddleware, requirePermission, requireAnyPermission } from "@/middleware/index.js";

const router = express.Router();
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

// Actually, "repair.read" is a known permission for Tech/Service roles in this project.
router.get("/appointments", canAll("repair.read"), controller.listAppointments);
router.get("/diagnostics", canAll("repair.read"), controller.listDiagnostics);
router.get("/parts", canAll("repair.part.read"), controller.listParts);

export default router;
