import { defineOperation } from "@/shared/contracts/operation.js";
import {
  workbenchCoreBranchListDataSchema,
  workbenchCoreIdParamsSchema,
  workbenchCoreNotificationDataSchema,
  workbenchCoreNotificationListDataSchema,
  workbenchCoreNotificationMutationDataSchema,
  workbenchCoreNotificationQuerySchema,
  workbenchCoreOverviewDataSchema,
} from "@/modules/workbench-core/validation/workbench-core.validation.js";

const common = Object.freeze({
  owner: "workbench-core",
  audience: "operations",
  source:
    "src/modules/workbench-core/contract/workbench-core.contract.js",
});

const response = (data) => ({
  status: 200,
  envelope: "success",
  data,
});

const workbenchCoreOperations = Object.freeze({
  overview: Object.freeze({
    get: defineOperation({
      ...common,
      operationId: "workbenchCore.operations.overview.get",
      auth:
        "permissions:inventory.read|analytics.read|pos.sale.create|repair.read|user.read|branch.read|customer.read",
      method: "get",
      path: "/workbench/overview",
      response: response(workbenchCoreOverviewDataSchema),
    }),
  }),
  branches: Object.freeze({
    list: defineOperation({
      ...common,
      operationId: "workbenchCore.operations.branches.list",
      auth:
        "permissions:inventory.read|pos.sale.create|repair.read|user.read|analytics.read|branch.read|customer.read",
      method: "get",
      path: "/workbench/branches",
      response: response(workbenchCoreBranchListDataSchema),
    }),
  }),
  notifications: Object.freeze({
    list: defineOperation({
      ...common,
      operationId:
        "workbenchCore.operations.notifications.list",
      auth:
        "permissions:inventory.read|pos.sale.create|repair.read|user.read|analytics.read|branch.read|customer.read",
      method: "get",
      path: "/workbench/notifications",
      request: {
        query: workbenchCoreNotificationQuerySchema,
      },
      response: response(
        workbenchCoreNotificationListDataSchema,
      ),
    }),
    markAllRead: defineOperation({
      ...common,
      operationId:
        "workbenchCore.operations.notifications.markAllRead",
      auth:
        "permissions:inventory.read|pos.sale.create|repair.read|user.read|analytics.read|branch.read|customer.read",
      method: "patch",
      path: "/workbench/notifications/read-all",
      response: response(
        workbenchCoreNotificationMutationDataSchema,
      ),
    }),
    markRead: defineOperation({
      ...common,
      operationId:
        "workbenchCore.operations.notifications.markRead",
      auth:
        "permissions:inventory.read|pos.sale.create|repair.read|user.read|analytics.read|branch.read|customer.read",
      method: "patch",
      path: "/workbench/notifications/:id/read",
      request: {
        params: workbenchCoreIdParamsSchema,
      },
      response: response(
        workbenchCoreNotificationDataSchema,
      ),
    }),
  }),
});

export { workbenchCoreOperations };
