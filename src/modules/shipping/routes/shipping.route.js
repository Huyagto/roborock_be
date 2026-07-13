import { Router } from "express";
import { authMiddleware, requirePermission, validate } from "@/middleware/index.js";
import * as controller from "../controller/shipping.controller.js";
import { districtQuerySchema, ghnFeeSchema, mockWebhookSchema, provinceQuerySchema } from "../validation/shipping.validation.js";

const router = Router();
router.use(authMiddleware);
router.get("/ghn/provinces", controller.listGhnProvinces);
router.get("/ghn/districts", validate(provinceQuerySchema, "query"), controller.listGhnDistricts);
router.get("/ghn/wards", validate(districtQuerySchema, "query"), controller.listGhnWards);
router.post("/ghn/fee", validate(ghnFeeSchema), controller.calculateGhnFee);
router.post("/orders/:orderId/create", requirePermission("online_order.update"), controller.createShippingOrder);
router.get("/mock/orders", requirePermission("online_order.read"), controller.listMockOrders);
router.post("/mock/orders/:id/complete", requirePermission("online_order.update"), controller.completeMockOrder);
router.post("/mock/webhook", requirePermission("online_order.update"), validate(mockWebhookSchema), controller.mockWebhook);

export default router;
