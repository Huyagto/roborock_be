import prisma from "@/config/prisma.js";
import { BACKOFFICE_ROLE_VALUES, ROLE_VALUES } from "@/shared/constants/roles.js";

const roleInclude = {
  permissions: {
    include: { permission: true },
    orderBy: [
      { permission: { moduleKey: "asc" } },
      { permission: { sortOrder: "asc" } },
      { permission: { key: "asc" } },
    ],
  },
};

function listRoles({ includeCustomer = false } = {}) {
  const roleNames = includeCustomer ? ROLE_VALUES : BACKOFFICE_ROLE_VALUES;

  return prisma.role.findMany({
    where: {
      name: { in: roleNames },
    },
    include: roleInclude,
    orderBy: { name: "asc" },
  });
}

function getRole(id, { includeCustomer = false } = {}) {
  const roleNames = includeCustomer ? ROLE_VALUES : BACKOFFICE_ROLE_VALUES;

  return prisma.role.findFirst({
    where: {
      id: Number(id),
      name: { in: roleNames },
    },
    include: roleInclude,
  });
}

function findRoleByName(name) {
  return prisma.role.findUnique({ where: { name } });
}

function createRole(data) {
  return prisma.role.create({ data, include: roleInclude });
}

function updateRole(id, data) {
  return prisma.role.update({
    where: { id: Number(id) },
    data,
    include: roleInclude,
  });
}

function listPermissions() {
  return prisma.permission.findMany({
    orderBy: [{ moduleKey: "asc" }, { sortOrder: "asc" }, { key: "asc" }],
  });
}

function findPermissionsByKeys(keys) {
  return prisma.permission.findMany({ where: { key: { in: keys } } });
}

async function replaceRolePermissions(roleId, permissionIds) {
  const numericRoleId = Number(roleId);

  await prisma.$transaction([
    prisma.rolePermission.deleteMany({ where: { roleId: numericRoleId } }),
    prisma.rolePermission.createMany({
      skipDuplicates: true,
      data: permissionIds.map((permissionId) => ({ roleId: numericRoleId, permissionId })),
    }),
  ]);

  return getRole(numericRoleId);
}

function listUsers({ search, status, roleName, scope = "backoffice" } = {}) {
  const where = {
    deletedAt: null,
  };

  if (scope !== "all") {
    where.role = {
      name: { in: BACKOFFICE_ROLE_VALUES },
    };
  }

  if (status) where.status = status;
  if (roleName) {
    where.role = {
      ...(where.role || {}),
      name: scope !== "all" ? { in: BACKOFFICE_ROLE_VALUES, equals: roleName } : { equals: roleName },
    };
  }
  if (search) {
    where.OR = [
      { fullName: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
    ];
  }

  return prisma.user.findMany({
    where,
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      role: { select: { id: true, name: true } },
      branchStaffs: {
        select: {
          branch: {
            select: {
              id: true,
              name: true,
              city: true,
              district: true,
              status: true,
            },
          },
        },
        orderBy: { branch: { name: "asc" } },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

function updateUserRole(userId, roleId) {
  return prisma.user.update({
    where: { id: Number(userId) },
    data: { roleId: Number(roleId) },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      role: { select: { id: true, name: true } },
      branchStaffs: {
        select: {
          branch: {
            select: {
              id: true,
              name: true,
              city: true,
              district: true,
              status: true,
            },
          },
        },
        orderBy: { branch: { name: "asc" } },
      },
    },
  });
}

async function getUserWithRole(userId) {
  return prisma.user.findFirst({
    where: {
      id: Number(userId),
      deletedAt: null,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      role: { select: { id: true, name: true } },
      branchStaffs: {
        select: {
          branch: {
            select: {
              id: true,
              name: true,
              city: true,
              district: true,
              status: true,
            },
          },
        },
        orderBy: { branch: { name: "asc" } },
      },
    },
  });
}

async function findBranchesByIds(branchIds) {
  return prisma.branch.findMany({
    where: {
      id: { in: branchIds.map(Number) },
      status: "ACTIVE",
    },
    select: { id: true },
  });
}

async function replaceUserBranches(userId, branchIds) {
  const numericUserId = Number(userId);

  await prisma.$transaction([
    prisma.branchStaff.deleteMany({ where: { staffId: numericUserId } }),
    ...(branchIds.length
      ? [
          prisma.branchStaff.createMany({
            skipDuplicates: true,
            data: branchIds.map((branchId) => ({
              staffId: numericUserId,
              branchId: Number(branchId),
            })),
          }),
        ]
      : []),
  ]);

  return getUserWithRole(numericUserId);
}

async function listAuditLogs({ skip = 0, take = 20, search, module, action, userId } = {}) {
  const where = {};

  if (module) where.module = module;
  if (action) where.action = action;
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

export {
  createRole,
  findPermissionsByKeys,
  findBranchesByIds,
  findRoleByName,
  getUserWithRole,
  getRole,
  listAuditLogs,
  listPermissions,
  listRoles,
  listUsers,
  replaceRolePermissions,
  replaceUserBranches,
  updateRole,
  updateUserRole,
};
