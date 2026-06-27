import { Router } from "express";
import { authRouter, usersRouter } from "../modules/index.js";

const router = Router();

router.get("/health", (req, res) => {
  res.json({ success: true, message: "OK" });
});

router.use("/auth", authRouter);
router.use("/users", usersRouter);

export default router;
