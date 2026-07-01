import express from "express";
import controller from "@/modules/hr/controller/hr.controller.js";
import { authMiddleware, requirePermission } from "@/middleware/index.js";

const router = express.Router();
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

router.get("/attendance", canAll("hr.attendance.read"), controller.listAttendance);
router.post("/attendance", canAll("hr.attendance.create"), controller.createAttendance);
router.patch("/attendance/:id", canAll("hr.attendance.update"), controller.updateAttendance);
router.get("/payroll", canAll("hr.payroll.read"), controller.listPayroll);
router.post("/payroll", canAll("hr.payroll.create"), controller.createPayroll);
router.patch("/payroll/:id", canAll("hr.payroll.update"), controller.updatePayroll);
router.get("/candidates", canAll("hr.recruitment.read"), controller.listCandidates);
router.post("/candidates", canAll("hr.recruitment.create"), controller.createCandidate);
router.patch("/candidates/:id", canAll("hr.recruitment.update"), controller.updateCandidate);

export default router;
