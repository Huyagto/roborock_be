import prisma from "@/config/prisma.js";
import { BACKOFFICE_ROLE_VALUES } from "@/shared/constants/roles.js";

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
          assignedAt: true,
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
        orderBy: { assignedAt: "desc" },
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
          assignedAt: true,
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
        orderBy: { assignedAt: "desc" },
      },
    },
  });
}

function createUser({ fullName, email, password, roleId, status }) {
  return prisma.user.create({
    data: {
      fullName,
      email,
      password,
      roleId: Number(roleId),
      status,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      role: { select: { id: true, name: true } },
      branchStaffs: {
        select: {
          assignedAt: true,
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
        orderBy: { assignedAt: "desc" },
      },
    },
  });
}

function updateUserProfile(userId, data) {
  return prisma.user.update({
    where: { id: Number(userId) },
    data,
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      role: { select: { id: true, name: true } },
      branchStaffs: {
        select: {
          assignedAt: true,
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
        orderBy: { assignedAt: "desc" },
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

export {
  createUser,
  findBranchesByIds,
  getUserWithRole,
  listUsers,
  replaceUserBranches,
  updateUserProfile,
  updateUserRole,
};
