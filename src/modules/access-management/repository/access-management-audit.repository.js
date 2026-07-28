import prisma from "@/config/prisma.js";

async function listAuditLogs({ skip = 0, take = 20, search, module, action, actions, userId, from, to } = {}) {
  const where = {};

  if (from || to) where.createdAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
  if (module) where.module = module;
  if (action) where.action = action;
  if (actions?.length) where.action = { in: actions };
  if (userId) where.userId = Number(userId);
  if (search) {
    where.OR = [
      { description: { contains: search, mode: "insensitive" } },
      { module: { contains: search, mode: "insensitive" } },
      { action: { contains: search, mode: "insensitive" } },
      { user: { email: { contains: search, mode: "insensitive" } } },
      { user: { fullName: { contains: search, mode: "insensitive" } } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { items, total };
}

export { listAuditLogs };
