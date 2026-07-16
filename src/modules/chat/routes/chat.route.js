import express from "express";

import { createRateLimiter, optionalAuthMiddleware, validate } from "@/middleware/index.js";

import * as controller from "../controller/chat.controller.js";
import * as validation from "../validation/chat.validation.js";

const router = express.Router();

router.use(optionalAuthMiddleware);
const chatLimiter = createRateLimiter({ windowMs: 60_000, max: 30, code: "CHAT_RATE_LIMITED" });

router.post("/sessions", chatLimiter, validate(validation.createChatSessionSchema), controller.createSession);
router.post("/messages", chatLimiter, validate(validation.chatMessageSchema), controller.sendMessage);
router.get("/sessions/:id/messages", validate(validation.chatSessionMessagesParamsSchema, "params"), validate(validation.chatSessionMessagesQuerySchema, "query"), controller.listMessages);

export default router;
