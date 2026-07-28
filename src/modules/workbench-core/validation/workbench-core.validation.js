import { z } from "zod";

const workbenchCoreIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).meta({ id: "WorkbenchCoreIdParams" });

const workbenchCoreNotificationQuerySchema = z.object({
  unreadOnly: z.union([
    z.boolean(),
    z.enum(["true", "false"]),
  ]).optional(),
  limit: z.coerce.number().int().positive().optional(),
}).passthrough().meta({
  id: "WorkbenchCoreNotificationQuery",
});

const workbenchCoreOverviewDataSchema = z.object({
  scope: z.enum(["global", "branch"]),
  branchIds: z.array(z.number().int().positive()),
}).passthrough().meta({
  id: "WorkbenchCoreOverviewData",
});

const workbenchCoreRecordSchema = z.object({
  id: z.number().int().positive(),
}).passthrough();

const workbenchCoreBranchListDataSchema = z
  .array(workbenchCoreRecordSchema)
  .meta({ id: "WorkbenchCoreBranchListData" });

const workbenchCoreNotificationDataSchema =
  workbenchCoreRecordSchema.meta({
    id: "WorkbenchCoreNotificationData",
  });

const workbenchCoreNotificationListDataSchema = z
  .array(workbenchCoreRecordSchema)
  .meta({ id: "WorkbenchCoreNotificationListData" });

const workbenchCoreNotificationMutationDataSchema = z
  .object({
    count: z.number().int().nonnegative(),
  })
  .passthrough()
  .meta({ id: "WorkbenchCoreNotificationMutationData" });

export {
  workbenchCoreBranchListDataSchema,
  workbenchCoreIdParamsSchema,
  workbenchCoreNotificationDataSchema,
  workbenchCoreNotificationListDataSchema,
  workbenchCoreNotificationMutationDataSchema,
  workbenchCoreNotificationQuerySchema,
  workbenchCoreOverviewDataSchema,
};
