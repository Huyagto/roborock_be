import * as repository from "@/modules/workbench-core/repository/workbench-core.repository.js";
import {
  getOperationalScope,
  operationalBranchScopePayload,
} from "@/shared/access/operational-scope.js";

async function getOverview(userId) {
  const { branchIds } = await getOperationalScope(userId);
  const summary = await repository.getOverview({ branchIds });

  return {
    ...summary,
    ...operationalBranchScopePayload(branchIds),
  };
}

async function listBranches(userId) {
  const { branchIds } = await getOperationalScope(userId);
  return repository.listBranchesByScope({ branchIds });
}

async function listNotifications(userId, query = {}) {
  await getOperationalScope(userId);
  return repository.listNotifications({
    userId,
    unreadOnly:
      query.unreadOnly === true ||
      query.unreadOnly === "true",
    limit: query.limit,
  });
}

async function markNotificationRead(userId, id) {
  await getOperationalScope(userId);
  const notification =
    await repository.markNotificationRead({ userId, id });

  if (!notification) {
    throw {
      status: 404,
      message: "Notification not found",
      code: "RESOURCE_NOT_FOUND",
    };
  }
  return notification;
}

async function markAllNotificationsRead(userId) {
  await getOperationalScope(userId);
  return repository.markAllNotificationsRead({ userId });
}

export {
  getOverview,
  listBranches,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
};
