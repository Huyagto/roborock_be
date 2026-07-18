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

function listBranchesDetailed() {
  return prisma.branch.findMany({
    include: {
      manager: { select: { id: true, fullName: true, email: true } },
      warehouses: { select: { id: true, name: true, type: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

function getBranch(id) {
  return prisma.branch.findUnique({
    where: { id: Number(id) },
    include: {
      manager: { select: { id: true, fullName: true, email: true } },
      warehouses: { select: { id: true, name: true, type: true } },
    },
  });
}

function findBranchByManagerId(managerId, excludeBranchId) {
  return prisma.branch.findFirst({
    where: {
      managerId: Number(managerId),
      ...(excludeBranchId ? { id: { not: Number(excludeBranchId) } } : {}),
    },
    select: { id: true, name: true },
  });
}

function createBranch(data) {
  const warehouseName = `Kho ${data.name}`.slice(0, 100);
  return prisma.branch.create({
    data: {
      ...data,
      warehouses: {
        create: {
          name: warehouseName,
          type: "BRANCH",
        },
      },
    },
    include: {
      manager: { select: { id: true, fullName: true, email: true } },
      warehouses: { select: { id: true, name: true, type: true } },
    },
  });
}

function updateBranch(id, data) {
  return prisma.branch.update({
    where: { id: Number(id) },
    data,
    include: {
      manager: { select: { id: true, fullName: true, email: true } },
      warehouses: { select: { id: true, name: true, type: true } },
    },
  });
}

async function listLoginLogs({ skip = 0, take = 20, search, status, userId, from, to } = {}) {
  const where = {};
  if (from || to) where.createdAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
  if (userId) where.userId = Number(userId);
  if (status === "ACTIVE") {
    where.revokedAt = null;
    where.expiresAt = { gt: new Date() };
  }
  if (status === "REVOKED") where.revokedAt = { not: null };
  if (status === "EXPIRED") {
    where.revokedAt = null;
    where.expiresAt = { lte: new Date() };
  }
  if (search) {
    where.OR = [
      { user: { email: { contains: search, mode: "insensitive" } } },
      { user: { fullName: { contains: search, mode: "insensitive" } } },
      { userAgent: { contains: search, mode: "insensitive" } },
      { ipAddress: { contains: search, mode: "insensitive" } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.refreshToken.findMany({
      where,
      skip,
      take,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.refreshToken.count({ where }),
  ]);

  return { items, total };
}

async function listPublicTables() {
  return prisma.$queryRawUnsafe(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> '_prisma_migrations'
    ORDER BY table_name ASC
  `);
}

async function listTableDependencies() {
  return prisma.$queryRawUnsafe(`
    SELECT
      tc.table_name AS table_name,
      ccu.table_name AS depends_on
    FROM information_schema.table_constraints tc
    JOIN information_schema.constraint_column_usage ccu
      ON tc.constraint_name = ccu.constraint_name
     AND tc.table_schema = ccu.table_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.table_schema = 'public'
      AND tc.table_name <> '_prisma_migrations'
      AND ccu.table_name <> '_prisma_migrations'
  `);
}

async function listTableRows(tableName) {
  return prisma.$queryRawUnsafe(`SELECT * FROM "${String(tableName).replace(/"/g, "\"\"")}"`);
}

async function truncateTables(tableNames) {
  const names = tableNames.map((tableName) => `"${String(tableName).replace(/"/g, "\"\"")}"`).join(", ");
  if (!names) return;
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
}

async function insertTableRow(tableName, row) {
  const columns = Object.keys(row);
  if (!columns.length) return;

  const escapedTableName = `"${String(tableName).replace(/"/g, "\"\"")}"`;
  const escapedColumns = columns.map((column) => `"${String(column).replace(/"/g, "\"\"")}"`).join(", ");
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
  const values = columns.map((column) => row[column]);

  await prisma.$executeRawUnsafe(
    `INSERT INTO ${escapedTableName} (${escapedColumns}) VALUES (${placeholders})`,
    ...values,
  );
}

async function syncTableSequence(tableName) {
  const escapedTableName = `"${String(tableName).replace(/"/g, "\"\"")}"`;
  await prisma.$executeRawUnsafe(`
    DO $$
    DECLARE
      seq_name text;
      max_id bigint;
    BEGIN
      SELECT pg_get_serial_sequence('${escapedTableName}', 'id') INTO seq_name;
      IF seq_name IS NOT NULL THEN
        EXECUTE 'SELECT COALESCE(MAX(id), 0) FROM ${escapedTableName}' INTO max_id;
        EXECUTE format('SELECT setval(%L, %s, true)', seq_name, max_id);
      END IF;
    END $$;
  `);
}

export {
  createBranch,
  createRole,
  createUser,
  findPermissionsByKeys,
  findBranchesByIds,
  findBranchByManagerId,
  findRoleByName,
  getUserWithRole,
  getBranch,
  getRole,
  listAuditLogs,
  listBranchesDetailed,
  listLoginLogs,
  listPermissions,
  listPublicTables,
  listRoles,
  listTableDependencies,
  listTableRows,
  listUsers,
  replaceRolePermissions,
  replaceUserBranches,
  syncTableSequence,
  truncateTables,
  insertTableRow,
  updateBranch,
  updateRole,
  updateUserProfile,
  updateUserRole,
};
