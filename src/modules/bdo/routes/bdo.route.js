import express from "express";
import controller from "@/modules/bdo/controller/bdo.controller.js";
import { authMiddleware, requirePermission } from "@/middleware/index.js";

const router = express.Router();
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

// Note: Using generic bdo.read permission. Or we could use specific ones like partner.read if they exist in schema.
router.get("/partners", canAll("bdo.read"), controller.listPartners);
router.get("/campaigns", canAll("bdo.read"), controller.listCampaigns);
router.get("/leads", canAll("bdo.read"), controller.listLeads);
router.get("/contracts", canAll("bdo.read"), controller.listContracts);
router.get("/performance", canAll("bdo.read"), controller.getPerformanceSummary);

export default router;
