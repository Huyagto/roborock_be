import { z } from "zod";

const createChatSessionSchema = z.object({
  title: z.string().trim().max(200).optional(),
  locale: z.string().trim().max(20).optional(),
  metadata: z.record(z.string(), z.any()).optional().or(z.null()),
  conversationType: z.enum(["GENERAL", "COMPLAINT", "WARRANTY"]).optional(),
});

const chatMessageSchema = z.object({
  sessionId: z.string().trim().min(1).max(50),
  sessionAccessToken: z.string().trim().min(32).max(200).optional(),
  message: z.string().trim().min(1).max(4000),
  metadata: z.record(z.string(), z.any()).optional().or(z.null()),
});

const chatSessionMessagesParamsSchema = z.object({
  id: z.string().trim().min(1).max(50),
});

const chatSessionMessagesQuerySchema = z.object({
  sessionAccessToken: z.string().trim().min(32).max(200).optional(),
});

export {
  chatMessageSchema,
  chatSessionMessagesParamsSchema,
  chatSessionMessagesQuerySchema,
  createChatSessionSchema,
};
