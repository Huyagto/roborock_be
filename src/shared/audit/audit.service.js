import prisma from "@/config/prisma.js";

async function recordAudit({
  userId,
  module,
  action,
  description = null,
  oldValue = null,
  newValue = null,
  ipAddress = null,
}) {
  if (!userId || !module || !action) return null;

  return prisma.auditLog.create({
    data: {
      userId: Number(userId),
      module,
      action,
      description,
      oldValue,
      newValue,
      ipAddress,
    },
  });
}

export { recordAudit };
