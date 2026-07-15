import success from "@/shared/responses/success.js";

import * as service from "../service/chat.service.js";

async function createSession(req, res, next) {
  try {
    return success(
      res,
      201,
      "Chat session created successfully",
      await service.createSession(req.user || null, req.validated || req.body),
    );
  } catch (error) {
    next(error);
  }
}

async function sendMessage(req, res, next) {
  try {
    return success(
      res,
      200,
      "Chat message sent successfully",
      await service.sendMessage(req.user || null, req.validated || req.body),
    );
  } catch (error) {
    next(error);
  }
}

async function listMessages(req, res, next) {
  try {
    return success(
      res,
      200,
      "Chat messages retrieved successfully",
      await service.listSessionMessages(req.user || null, req.params.id, req.validated?.sessionAccessToken),
    );
  } catch (error) {
    next(error);
  }
}

export { createSession, listMessages, sendMessage };
