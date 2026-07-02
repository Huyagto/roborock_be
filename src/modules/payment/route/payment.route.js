import express from "express";
import { validate } from "@/middleware/index.js";
import * as controller from "@/modules/payment/controller/payment.controller.js";
import * as validation from "@/modules/payment/validation/payment.validation.js";

const router = express.Router();

router.post("/zalopay/create", validate(validation.zalopayCreateSchema), controller.createZaloPayOrder);
router.post("/zalopay/callback", controller.handleZaloPayCallback);

export default router;
