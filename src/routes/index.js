import { Router } from "express";
import {
  authRouter,
  clientRouter,
  productManagerRouter,
  productsRouter,
  usersRouter,
} from "@/modules/index.js";

const router = Router();

router.get("/health", (req, res) => {
  res.json({ success: true, message: "OK" });
});

router.use("/auth", authRouter);
router.use("/users", usersRouter);
router.use("/products", productsRouter);
router.use("/product-manager", productManagerRouter);
router.use("/client", clientRouter);

export default router;
