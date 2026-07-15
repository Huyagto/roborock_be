import express from "express";

import prisma from "@/config/prisma.js";
import { verifyAccessToken } from "@/config/jwt.js";
import { createRateLimiter, validate } from "@/middleware/index.js";

import * as controller from "../controller/chat.controller.js";
import * as validation from "../validation/chat.validation.js";

const router = express.Router();

async function optionalAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) {
    req.user = null;
    return next();
  }

  try {
    const token = auth.split(" ")[1];
    const payload = verifyAccessToken(token);
    const user = await prisma.user.findFirst({
      where: {
        id: Number(payload.sub),
        status: "ACTIVE",
        deletedAt: null,
      },
      include: {
        role: true,
      },
    });

    req.user = user ? { id: user.id, role: user.role?.name || null } : null;
    return next();
  } catch {
    req.user = null;
    return next();
  }
}

router.use(optionalAuth);
const chatLimiter = createRateLimiter({ windowMs: 60_000, max: 30, code: "CHAT_RATE_LIMITED" });

router.post("/sessions", chatLimiter, validate(validation.createChatSessionSchema), controller.createSession);
router.post("/messages", chatLimiter, validate(validation.chatMessageSchema), controller.sendMessage);
router.get("/sessions/:id/messages", validate(validation.chatSessionMessagesParamsSchema, "params"), validate(validation.chatSessionMessagesQuerySchema, "query"), controller.listMessages);

export default router;
