import { z } from "zod";

const staffSalesQuerySchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

const branchPerformanceQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(20),
});

const slowMovingInventoryQuerySchema = z.object({
  daysWithoutMovement: z.coerce.number().int().positive().default(30),
  limit: z.coerce.number().int().positive().max(200).default(50),
});

const approvalHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).default(50),
});

export {
  approvalHistoryQuerySchema,
  branchPerformanceQuerySchema,
  slowMovingInventoryQuerySchema,
  staffSalesQuerySchema,
};
