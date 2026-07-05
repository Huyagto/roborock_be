import { Router } from "express";
import {
  accessManagementRouter,
  authRouter,
  clientRouter,
  contentManagementRouter,
  productsRouter,
  usersRouter,
  cartRouter,
  workbenchRouter,
  hrRouter,
  bodRouter,
  techRouter,
  profilesRouter,
  paymentRouter,
  shippingRouter
} from "@/modules/index.js";

const router = Router();

router.get("/health", (req, res) => {
  res.json({ success: true, message: "OK" });
});

router.use("/auth", authRouter);
router.use("/users", usersRouter);
router.use("/products", productsRouter);
router.use("/content-management", contentManagementRouter);
router.use("/client", clientRouter);
router.use("/access-management", accessManagementRouter);

router.use("/cart", cartRouter);

router.use("/workbench", workbenchRouter);
router.use("/hr", hrRouter);
router.use("/bod", bodRouter);
router.use("/tech", techRouter);
router.use("/profiles", profilesRouter);
router.use("/payment", paymentRouter);
router.use("/shipping", shippingRouter);

export default router;
