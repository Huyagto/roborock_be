import { z } from "zod";

const diagnosticStatus = z.enum(["DRAFT", "IN_PROGRESS", "COMPLETED", "ESCALATED"]);
const faultyStatus = z.enum(["PENDING", "REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"]);

const diagnosticSaveSchema = z.object({
  diagnosticId: z.coerce.number().int().positive().optional(),
  faultyProductId: z.coerce.number().int().positive(),
  issue: z.string().trim().min(1).max(1000),
  inspectionResult: z.string().trim().min(1).max(5000),
  classification: z.enum(["USER_ERROR", "TECHNICAL_ERROR", "MANUFACTURER_ERROR"]).optional(),
  recommendation: z.enum(["REPAIR", "REPLACE", "SEND_VENDOR", "WARRANTY_REJECTED"]).optional(),
  evidenceUrls: z.array(z.string().url()).max(10).optional(),
  inspectionFormCode: z.string().trim().max(100).optional(),
  status: diagnosticStatus.optional(),
  faultyStatus: faultyStatus.optional(),
});

const escalationCreateSchema = z.object({
  faultyProductId: z.coerce.number().int().positive(),
  targetRole: z.literal("STORE_SUPERVISOR").optional().default("STORE_SUPERVISOR"),
  note: z.string().trim().max(2000).optional(),
});

export { diagnosticSaveSchema, escalationCreateSchema };
