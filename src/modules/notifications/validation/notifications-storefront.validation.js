import { z } from "zod";
import { numberLike } from "@/shared/validation/coercion.js";

const notificationsListQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(50).default(10)),
  isRead: z.enum(["true", "false"]).optional(),
  unreadOnly: z.enum(["true", "false"]).optional(),
  entityType: z.string().trim().max(50).optional(),
}).meta({ id: "NotificationsStorefrontListQuery" });

const notificationIdParamsSchema = z.object({
  id: z.union([
    z.string().trim().min(1),
    z.number().int().positive(),
  ]),
}).meta({ id: "NotificationsStorefrontIdParams" });

const notificationStatusBodySchema = z.object({
  isRead: z.boolean(),
}).meta({ id: "NotificationsStorefrontStatusBody" });

const nullableStringSchema = z.string().nullable().optional();
const nullableIdentifierSchema = z.union([
  z.number().int(),
  z.string(),
]).nullable().optional();

const notificationWireSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  message: z.string(),
  entityType: nullableStringSchema,
  entityId: nullableIdentifierSchema,
  actionUrl: nullableStringSchema,
  metadata: z.unknown().nullable().optional(),
  isRead: z.boolean(),
  createdAt: z.string(),
}).passthrough();

const notificationsPaginationSchema = z.object({
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().positive(),
}).passthrough();

const notificationsListDataSchema = z.object({
  items: z.array(notificationWireSchema),
  pagination: notificationsPaginationSchema,
  unreadCount: z.number().int().nonnegative(),
}).passthrough().meta({ id: "NotificationsStorefrontListData" });

const notificationDataSchema = notificationWireSchema.meta({
  id: "NotificationsStorefrontNotificationData",
});

const notificationsMarkAllReadDataSchema = z.object({
  updatedCount: z.number().int().nonnegative(),
}).passthrough().meta({ id: "NotificationsStorefrontMarkAllReadData" });

export {
  notificationDataSchema,
  notificationIdParamsSchema,
  notificationStatusBodySchema,
  notificationsListDataSchema,
  notificationsListQuerySchema,
  notificationsMarkAllReadDataSchema,
};
