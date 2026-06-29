import express from "express";
import controller from "@/modules/hr/controller/hr.controller.js";
import { authMiddleware, requirePermission } from "@/middleware/index.js";

const router = express.Router();
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

router.get("/attendance", canAll("hr.attendance.read"), controller.listAttendance);
router.get("/payroll", canAll("hr.payroll.read"), controller.listPayroll);
router.get("/candidates", canAll("hr.recruitment.read"), controller.listCandidates);
router.post("/candidates", canAll("hr.recruitment.create"), controller.createCandidate);

export default router;
