import { z } from "zod";

const statusFilterSchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
});

export {
  statusFilterSchema,
};
