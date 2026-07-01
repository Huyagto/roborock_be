import express from "express";
import controller from "@/modules/bod/controller/bod.controller.js";
import { authMiddleware, requireAnyPermission } from "@/middleware/index.js";

const router = express.Router();
const canAny = (...permissions) => requireAnyPermission(...permissions);

router.use(authMiddleware);

router.get("/partners", canAny("partner.read", "analytics.read"), controller.listPartners);
router.get("/campaigns", canAny("marketing.campaign.read", "analytics.read"), controller.listCampaigns);
router.get("/leads", canAny("marketing.lead.read", "analytics.read"), controller.listLeads);
router.get("/contracts", canAny("contract.read", "analytics.read"), controller.listContracts);
router.get("/performance", canAny("analytics.read", "partner.read", "marketing.lead.read"), controller.getPerformanceSummary);

export default router;
