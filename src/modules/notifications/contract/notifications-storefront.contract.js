import { defineOperation } from "@/shared/contracts/operation.js";
import {
  notificationDataSchema,
  notificationIdParamsSchema,
  notificationStatusBodySchema,
  notificationsListDataSchema,
  notificationsListQuerySchema,
  notificationsMarkAllReadDataSchema,
} from "@/modules/notifications/validation/notifications-storefront.validation.js";

const commonMetadata = Object.freeze({
  owner: "notifications",
  audience: "storefront",
  source:
    "src/modules/notifications/contract/notifications-storefront.contract.js",
});

function successResponse(data) {
  return {
    status: 200,
    envelope: "success",
    data,
  };
}

const notificationsStorefrontOperations = Object.freeze({
  list: defineOperation({
    ...commonMetadata,
    operationId: "notifications.storefront.list",
    auth: "permission:notification.read",
    method: "get",
    path: "/client/notifications",
    request: { query: notificationsListQuerySchema },
    response: successResponse(notificationsListDataSchema),
  }),
  markAllRead: defineOperation({
    ...commonMetadata,
    operationId: "notifications.storefront.markAllRead",
    auth: "permission:notification.update",
    method: "patch",
    path: "/client/notifications/read-all",
    response: successResponse(notificationsMarkAllReadDataSchema),
  }),
  markRead: defineOperation({
    ...commonMetadata,
    operationId: "notifications.storefront.markRead",
    auth: "permission:notification.update",
    method: "patch",
    path: "/client/notifications/:id/read",
    request: { params: notificationIdParamsSchema },
    response: successResponse(notificationDataSchema),
  }),
  update: defineOperation({
    ...commonMetadata,
    operationId: "notifications.storefront.update",
    auth: "permission:notification.update",
    method: "patch",
    path: "/client/notifications/:id",
    request: {
      body: notificationStatusBodySchema,
      params: notificationIdParamsSchema,
    },
    response: successResponse(notificationDataSchema),
  }),
});

export { notificationsStorefrontOperations };
