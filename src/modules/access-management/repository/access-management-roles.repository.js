import prisma from "@/config/prisma.js";
import {
  BACKOFFICE_ROLE_VALUES,
  ROLE_VALUES,
} from "@/shared/constants/roles.js";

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

  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId: numericRoleId } });
    await tx.rolePermission.createMany({
      skipDuplicates: true,
      data: permissionIds.map((permissionId) => ({ roleId: numericRoleId, permissionId })),
    });
  });

  return getRole(numericRoleId);
}

export {
  createRole,
  findPermissionsByKeys,
  findRoleByName,
  getRole,
  listPermissions,
  listRoles,
  replaceRolePermissions,
  updateRole,
};
