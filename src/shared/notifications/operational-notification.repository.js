import { ROLES } from "@/shared/constants/roles.js";

const BRANCH_SCOPED_NOTIFICATION_ROLES = new Set([
  ROLES.POS_STAFF,
  ROLES.CUSTOMER_SERVICE_STAFF,
  ROLES.WAREHOUSE_STAFF,
  ROLES.TECHNICAL_STAFF,
  ROLES.STORE_SUPERVISOR,
]);

async function notifyUsers(
  tx,
  users,
  {
    title,
    message,
    entityType,
    entityId,
    actionUrl,
    metadata,
  },
) {
  const userIds = [
    ...new Set(
      (users || [])
        .map((user) => Number(user.id))
        .filter(Boolean),
    ),
  ];
  if (!userIds.length) return;

  await tx.notification.createMany({
    data: userIds.map((userId) => ({
      userId,
      title,
      message,
      entityType,
      entityId,
      actionUrl,
      metadata,
    })),
  });
}

async function notifyRole(
  tx,
  {
    roleName,
    branchId,
    title,
    message,
    entityType,
    entityId,
    actionUrl,
    metadata,
  },
) {
  const users = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: roleName },
      ...(branchId &&
      BRANCH_SCOPED_NOTIFICATION_ROLES.has(roleName)
        ? {
            branchStaffs: {
              some: { branchId: Number(branchId) },
            },
          }
        : {}),
    },
    select: { id: true },
  });

  await notifyUsers(tx, users, {
    title,
    message,
    entityType,
    entityId,
    actionUrl,
    metadata,
  });
}

export { notifyRole, notifyUsers };
