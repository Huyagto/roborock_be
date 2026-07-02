import express from "express";
import { validate } from "@/middleware/index.js";
import * as controller from "@/modules/payment/controller/payment.controller.js";
import * as validation from "@/modules/payment/validation/payment.validation.js";

const router = express.Router();

router.post("/zalopay/create", validate(validation.zalopayCreateSchema), controller.createZaloPayOrder);
router.post("/zalopay/callback", controller.handleZaloPayCallback);
router.post("/vnpay/create", validate(validation.vnpayCreateSchema), controller.createVnpayPayment);
router.get("/vnpay/ipn", controller.handleVnpayIpn);
router.get("/vnpay/return", controller.handleVnpayReturn);

export default router;
