import prisma from "@/config/prisma.js";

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

function listRoles() {
  return prisma.role.findMany({
    include: roleInclude,
    orderBy: { name: "asc" },
  });
}

function getRole(id) {
  return prisma.role.findUnique({
    where: { id: Number(id) },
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

function listUsers() {
  return prisma.user.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      role: { select: { id: true, name: true } },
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
    },
  });
}

export {
  createRole,
  findPermissionsByKeys,
  findRoleByName,
  getRole,
  listPermissions,
  listRoles,
  listUsers,
  replaceRolePermissions,
  updateRole,
  updateUserRole,
};
