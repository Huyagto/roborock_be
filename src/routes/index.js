import { Router } from "express";
import {
  accessManagementRouter,
  authRouter,
  chatRouter,
  clientRouter,
  contentManagementRouter,
  knowledgeRouter,
  cartRouter,
  workbenchRouter,
  bodRouter,
  techRouter,
  profilesRouter,
  paymentRouter,
  shippingRouter,
  stockReplenishmentRouter,
  afterSalesRouter,
  supplierReturnsRouter,
  purchaseOrdersRouter,
} from "@/modules/index.js";

const router = Router();

router.get("/health", (req, res) => {
  res.json({ success: true, message: "OK" });
});

router.use("/auth", authRouter);
router.use("/content-management", contentManagementRouter);
router.use("/client", clientRouter);
router.use("/chat", chatRouter);
router.use("/knowledge", knowledgeRouter);
router.use("/access-management", accessManagementRouter);

router.use("/cart", cartRouter);

router.use("/workbench", workbenchRouter);
router.use("/bod", bodRouter);
router.use("/tech", techRouter);
router.use("/profiles", profilesRouter);
router.use("/payment", paymentRouter);
router.use("/shipping", shippingRouter);
router.use("/stock-replenishment", stockReplenishmentRouter);
router.use("/after-sales", afterSalesRouter);
router.use("/supplier-returns", supplierReturnsRouter);
router.use("/purchase-orders", purchaseOrdersRouter);

export default router;
