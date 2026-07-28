import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { notificationsStorefrontOperations } from "../src/modules/notifications/contract/notifications-storefront.contract.js";
import notificationsRouter from "../src/modules/notifications/routes/notifications-storefront.route.js";
import {
  notificationDataSchema,
  notificationsListDataSchema,
} from "../src/modules/notifications/validation/notifications-storefront.validation.js";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/notifications/service/notifications-storefront.service.js",
);
const repositoryPath = path.join(
  directory,
  "../src/modules/notifications/repository/notifications-storefront.repository.js",
);
const controllerPath = path.join(
  directory,
  "../src/modules/notifications/controller/notifications-storefront.controller.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function listRouterOperations(router) {
  return router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((method) => ({
        method,
        path: layer.route.path,
        handlers: layer.route.stack.length,
      })),
    );
}

test("notifications contracts preserve all four client URLs and permissions", () => {
  assert.deepEqual(
    Object.values(notificationsStorefrontOperations).map(
      ({ operationId, owner, audience, auth, method, path }) => ({
        operationId,
        owner,
        audience,
        auth,
        method,
        path,
      }),
    ),
    [
      {
        operationId: "notifications.storefront.list",
        owner: "notifications",
        audience: "storefront",
        auth: "permission:notification.read",
        method: "get",
        path: "/client/notifications",
      },
      {
        operationId: "notifications.storefront.markAllRead",
        owner: "notifications",
        audience: "storefront",
        auth: "permission:notification.update",
        method: "patch",
        path: "/client/notifications/read-all",
      },
      {
        operationId: "notifications.storefront.markRead",
        owner: "notifications",
        audience: "storefront",
        auth: "permission:notification.update",
        method: "patch",
        path: "/client/notifications/:id/read",
      },
      {
        operationId: "notifications.storefront.update",
        owner: "notifications",
        audience: "storefront",
        auth: "permission:notification.update",
        method: "patch",
        path: "/client/notifications/:id",
      },
    ],
  );
});

test("notifications router uses full contract paths and preserves middleware layers", () => {
  assert.deepEqual(listRouterOperations(notificationsRouter), [
    { method: "get", path: "/client/notifications", handlers: 4 },
    {
      method: "patch",
      path: "/client/notifications/read-all",
      handlers: 3,
    },
    {
      method: "patch",
      path: "/client/notifications/:id/read",
      handlers: 3,
    },
    { method: "patch", path: "/client/notifications/:id", handlers: 4 },
  ]);
});

test("every notifications schema is deterministic-manifest compatible", () => {
  for (const operation of Object.values(notificationsStorefrontOperations)) {
    assert.equal(operation.response.status, 200);
    assert.equal(operation.response.envelope, "success");
    assert.ok(operation.response.data.meta()?.id);
    assert.doesNotThrow(() => z.toJSONSchema(operation.response.data));

    for (const schema of Object.values(operation.request || {})) {
      assert.ok(schema.meta()?.id);
      assert.doesNotThrow(() => z.toJSONSchema(schema));
    }
  }
});

test("notifications service preserves filters, pagination, and unread count", async () => {
  const calls = [];
  const service = await loadModuleWithMocks(servicePath, {
    "@/modules/notifications/repository/notifications-storefront.repository.js": {
      findNotifications: async (query) => {
        calls.push(["find", query]);
        return [{ id: 41 }];
      },
      countNotifications: async (where) => {
        calls.push(["count", where]);
        return 11;
      },
      countUnreadNotifications: async (customerId) => {
        calls.push(["unread", customerId]);
        return 4;
      },
      findOwnedNotification: async () => null,
      markAllNotificationsRead: async () => ({ count: 0 }),
      updateNotification: async () => null,
    },
  });

  const result = await service.listNotifications(9, {
    page: "2",
    limit: "5",
    unreadOnly: "true",
    isRead: "true",
    entityType: "ORDER",
  });

  assert.deepEqual(toPlain(calls), [
    [
      "find",
      {
        where: { userId: 9, isRead: false, entityType: "ORDER" },
        skip: 5,
        take: 5,
      },
    ],
    ["count", { userId: 9, isRead: false, entityType: "ORDER" }],
    ["unread", 9],
  ]);
  assert.deepEqual(toPlain(result), {
    items: [{ id: 41 }],
    pagination: {
      page: 2,
      limit: 5,
      total: 11,
      totalPages: 3,
    },
    unreadCount: 4,
  });
});

test("notifications service keeps the legacy default page size of twenty", async () => {
  const queries = [];
  const service = await loadModuleWithMocks(servicePath, {
    "@/modules/notifications/repository/notifications-storefront.repository.js": {
      findNotifications: async (query) => {
        queries.push(query);
        return [];
      },
      countNotifications: async () => 0,
      countUnreadNotifications: async () => 0,
      findOwnedNotification: async () => null,
      markAllNotificationsRead: async () => ({ count: 0 }),
      updateNotification: async () => null,
    },
  });

  const result = await service.listNotifications(9, {});

  assert.equal(queries[0].take, 20);
  assert.equal(result.pagination.limit, 20);
  assert.equal(result.pagination.totalPages, 1);
});

test("notification mutations verify ownership before updating", async () => {
  const calls = [];
  const service = await loadModuleWithMocks(servicePath, {
    "@/modules/notifications/repository/notifications-storefront.repository.js": {
      findNotifications: async () => [],
      countNotifications: async () => 0,
      countUnreadNotifications: async () => 0,
      findOwnedNotification: async (...args) => {
        calls.push(["findOwned", ...args]);
        return { id: 42 };
      },
      markAllNotificationsRead: async (customerId) => {
        calls.push(["markAll", customerId]);
        return { count: 3 };
      },
      updateNotification: async (...args) => {
        calls.push(["update", ...args]);
        return { id: args[0], isRead: args[1].isRead };
      },
    },
  });

  const marked = await service.markNotificationRead(9, "42");
  const updated = await service.updateNotificationStatus(9, "42", false);
  const all = await service.markAllNotificationsRead(9);

  assert.deepEqual(toPlain(calls), [
    ["findOwned", 9, "42"],
    ["update", 42, { isRead: true }],
    ["findOwned", 9, "42"],
    ["update", 42, { isRead: false }],
    ["markAll", 9],
  ]);
  assert.equal(marked.isRead, true);
  assert.equal(updated.isRead, false);
  assert.deepEqual(toPlain(all), { updatedCount: 3 });
});

test("notification mutations preserve the ownership error contract", async () => {
  const service = await loadModuleWithMocks(servicePath, {
    "@/modules/notifications/repository/notifications-storefront.repository.js": {
      findNotifications: async () => [],
      countNotifications: async () => 0,
      countUnreadNotifications: async () => 0,
      findOwnedNotification: async () => null,
      markAllNotificationsRead: async () => ({ count: 0 }),
      updateNotification: async () => {
        throw new Error("must not update");
      },
    },
  });

  await assert.rejects(
    () => service.markNotificationRead(9, 404),
    (error) => {
      assert.deepEqual(toPlain(error), {
        status: 404,
        code: "NOTIFICATION_NOT_FOUND",
        message: "Notification not found",
      });
      return true;
    },
  );
});

test("notifications repository scopes reads and writes to the customer", async () => {
  const calls = [];
  const repository = await loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": {
      default: {
        notification: {
          findMany: async (query) => {
            calls.push(["findMany", query]);
            return [];
          },
          count: async (query) => {
            calls.push(["count", query]);
            return 0;
          },
          findFirst: async (query) => {
            calls.push(["findFirst", query]);
            return { id: 42 };
          },
          update: async (query) => {
            calls.push(["update", query]);
            return { id: 42 };
          },
          updateMany: async (query) => {
            calls.push(["updateMany", query]);
            return { count: 2 };
          },
        },
      },
    },
  });

  await repository.findNotifications({
    where: { userId: 9, isRead: false },
    skip: 5,
    take: 5,
  });
  await repository.countNotifications({ userId: 9 });
  await repository.countUnreadNotifications(9);
  await repository.findOwnedNotification(9, "42");
  await repository.updateNotification(42, { isRead: true });
  await repository.markAllNotificationsRead(9);

  assert.deepEqual(toPlain(calls[0][1]), {
    where: { userId: 9, isRead: false },
    select: {
      id: true,
      title: true,
      message: true,
      entityType: true,
      entityId: true,
      actionUrl: true,
      metadata: true,
      isRead: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: 5,
    take: 5,
  });
  assert.deepEqual(toPlain(calls.slice(1)), [
    ["count", { where: { userId: 9 } }],
    ["count", { where: { userId: 9, isRead: false } }],
    [
      "findFirst",
      { where: { id: 42, userId: 9 }, select: { id: true } },
    ],
    [
      "update",
      {
        where: { id: 42 },
        data: { isRead: true },
        select: {
          id: true,
          title: true,
          message: true,
          entityType: true,
          entityId: true,
          actionUrl: true,
          metadata: true,
          isRead: true,
          createdAt: true,
        },
      },
    ],
    [
      "updateMany",
      {
        where: { userId: 9, isRead: false },
        data: { isRead: true },
      },
    ],
  ]);
});

test("notifications controller preserves messages and raw list query behavior", async () => {
  const serviceCalls = [];
  const responses = [];
  const controller = await loadModuleWithMocks(controllerPath, {
    "@/modules/notifications/service/notifications-storefront.service.js": {
      listNotifications: async (...args) => {
        serviceCalls.push(["list", ...args]);
        return { items: [] };
      },
      markNotificationRead: async (...args) => {
        serviceCalls.push(["markRead", ...args]);
        return { id: 42, isRead: true };
      },
      updateNotificationStatus: async (...args) => {
        serviceCalls.push(["update", ...args]);
        return { id: 42, isRead: args[2] };
      },
      markAllNotificationsRead: async (...args) => {
        serviceCalls.push(["markAll", ...args]);
        return { updatedCount: 3 };
      },
    },
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responses.push({ status, message, data });
        return data;
      },
    },
  });
  const nextCalls = [];
  const baseRequest = {
    user: { id: 9 },
    params: { id: "42" },
    query: { page: "2" },
    validated: { page: 2, isRead: false },
  };

  await controller.listNotifications(baseRequest, {}, (error) =>
    nextCalls.push(error));
  await controller.markNotificationRead(baseRequest, {}, (error) =>
    nextCalls.push(error));
  await controller.updateNotificationStatus(baseRequest, {}, (error) =>
    nextCalls.push(error));
  await controller.markAllNotificationsRead(baseRequest, {}, (error) =>
    nextCalls.push(error));

  assert.deepEqual(toPlain(serviceCalls), [
    ["list", 9, { page: "2" }],
    ["markRead", 9, "42"],
    ["update", 9, "42", false],
    ["markAll", 9],
  ]);
  assert.deepEqual(toPlain(responses), [
    {
      status: 200,
      message: "Notifications retrieved successfully",
      data: { items: [] },
    },
    {
      status: 200,
      message: "Notification marked as read",
      data: { id: 42, isRead: true },
    },
    {
      status: 200,
      message: "Notification updated successfully",
      data: { id: 42, isRead: false },
    },
    {
      status: 200,
      message: "Notifications marked as read",
      data: { updatedCount: 3 },
    },
  ]);
  assert.deepEqual(nextCalls, []);
});

test("notifications response schemas enforce core fields and tolerate extras", () => {
  const notification = {
    id: 42,
    title: "Đơn hàng đang giao",
    message: "Đơn hàng RBV-42 đang được giao",
    entityType: "ORDER",
    entityId: 42,
    actionUrl: "/orders/42",
    metadata: { status: "SHIPPING" },
    isRead: false,
    createdAt: "2026-07-29T00:00:00.000Z",
    futureField: "kept",
  };
  const detail = notificationDataSchema.parse(notification);
  const list = notificationsListDataSchema.parse({
    items: [notification],
    pagination: {
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    },
    unreadCount: 1,
    legacyEnvelopeField: true,
  });

  assert.equal(detail.futureField, "kept");
  assert.equal(list.items[0].futureField, "kept");
  assert.equal(list.legacyEnvelopeField, true);
  assert.throws(
    () =>
      notificationDataSchema.parse({
        id: 42,
        title: "Missing message",
        isRead: false,
        createdAt: "2026-07-29T00:00:00.000Z",
      }),
    /message/,
  );
});
