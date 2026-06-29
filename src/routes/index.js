import { Router } from "express";
import {
  accessManagementRouter,
  authRouter,
  clientRouter,
  contentManagementRouter,
  productsRouter,
  usersRouter,
  cartRouter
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

export default router;
