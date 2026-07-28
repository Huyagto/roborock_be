import { Router } from "express";
import {
  accessManagementRouter,
  authRouter,
  catalogRouter,
  contentRouter,
  chatRouter,
  contentManagementRouter,
  locationsRouter,
  knowledgeRouter,
  notificationsRouter,
  ordersRouter,
  supportRouter,
  cartRouter,
  customerCareRouter,
  inventoryRouter,
  posRouter,
  procurementRouter,
  reportingRouter,
  transfersRouter,
  workbenchCoreRouter,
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
router.use(catalogRouter);
router.use(contentRouter);
router.use(locationsRouter);
router.use(notificationsRouter);
router.use(ordersRouter);
router.use(supportRouter);
router.use("/chat", chatRouter);
router.use("/knowledge", knowledgeRouter);
router.use("/access-management", accessManagementRouter);

router.use(cartRouter);

router.use(customerCareRouter);
router.use(inventoryRouter);
router.use(posRouter);
router.use(procurementRouter);
router.use(reportingRouter);
router.use(transfersRouter);
router.use(workbenchCoreRouter);
router.use("/bod", bodRouter);
router.use("/tech", techRouter);
router.use("/profiles", profilesRouter);
router.use(paymentRouter);
router.use("/shipping", shippingRouter);
router.use("/stock-replenishment", stockReplenishmentRouter);
router.use("/after-sales", afterSalesRouter);
router.use("/supplier-returns", supplierReturnsRouter);
router.use("/purchase-orders", purchaseOrdersRouter);

export default router;
