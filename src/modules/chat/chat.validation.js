import { z } from "zod";

const createChatSessionSchema = z.object({
  title: z.string().trim().max(200).optional(),
  locale: z.string().trim().max(20).optional(),
  metadata: z.record(z.string(), z.any()).optional().or(z.null()),
});

const chatMessageSchema = z.object({
  sessionId: z.string().trim().max(50).optional(),
  message: z.string().trim().min(1).max(4000),
  metadata: z.record(z.string(), z.any()).optional().or(z.null()),
});

const chatSessionMessagesParamsSchema = z.object({
  id: z.string().trim().min(1).max(50),
});

export {
  chatMessageSchema,
  chatSessionMessagesParamsSchema,
  createChatSessionSchema,
};
