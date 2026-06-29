import * as repo from "@/modules/access-management/repository/access-management.repository.js";
import { publishToRole, publishToUser } from "@/shared/realtime/event-bus.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import {
  LEVEL_1_ROLE_VALUES,
  ROLE_VALUES,
  ROLES,
  STANDARD_ROLE_ORDER,
} from "@/shared/constants/roles.js";

const ROLE_META = {
  [ROLES.SYSTEM_ADMIN]: { category: "system", label: "System", level: 5 },
  [ROLES.BOD]: { category: "executive", label: "Executive", level: 4 },
  [ROLES.HR_MANAGER]: { category: "manager", label: "Manager", level: 3 },
  [ROLES.PRODUCT_MANAGER]: { category: "manager", label: "Manager", level: 3 },
  [ROLES.OPERATIONS_MANAGER]: { category: "manager", label: "Manager", level: 3 },
  [ROLES.STORE_SUPERVISOR]: { category: "supervisor", label: "Supervisor", level: 2 },
  [ROLES.POS_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.CUSTOMER_SERVICE_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.TECHNICAL_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.WAREHOUSE_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.CUSTOMER]: { category: "customer", label: "Customer", level: 0 },
};

const ROLE_ORDER_MAP = STANDARD_ROLE_ORDER.reduce((map, roleName, index) => {
  map[roleName] = index;
  return map;
}, {});

function permissionDto(permission) {
  const [resource, action = "manage"] = permission.key.split(".");

  return {
    id: permission.id,
    code: permission.key,
    key: permission.key,
    resource,
    action,
    moduleKey: permission.moduleKey || resource,
    moduleName: permission.moduleName || resource,
    actionKey: permission.actionKey || action,
    sortOrder: permission.sortOrder || 0,
    name: permission.name,
    description: permission.description,
  };
}

function roleDto(role) {
  const meta = ROLE_META[role.name] || { category: "custom", label: "Custom", level: 0 };

  return {
    id: role.id,
    name: role.name,
    category: meta.category,
    level: meta.level,
    roleGroupLabel: meta.label,
    sortOrder: ROLE_ORDER_MAP[role.name] ?? 999,
    permissions: (role.permissions || []).map((item) => permissionDto(item.permission)),
  };
}

function userDto(user) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    status: user.status,
    role: user.role,
    branches: (user.branchStaffs || []).map((item) => item.branch),
  };
}

function pagination(page, limit, total) {
  return {
    total,
    page: Number(page),
    limit: Number(limit),
    totalPages: Math.ceil(total / limit),
  };
}

function auditLogDto(log) {
  return {
    id: String(log.id),
    module: log.module,
    action: log.action,
    description: log.description,
    oldValue: log.oldValue,
    newValue: log.newValue,
    ipAddress: log.ipAddress,
    createdAt: log.createdAt,
    user: log.user
      ? {
          id: log.user.id,
          fullName: log.user.fullName,
          email: log.user.email,
        }
      : null,
  };
}

async function listRoles() {
  const roles = await repo.listRoles();
  return roles
    .map(roleDto)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

async function getRole(id) {
  const role = await repo.getRole(id);
  if (!role) throw { status: 404, message: "Role not found", code: "RESOURCE_NOT_FOUND" };
  return roleDto(role);
}

async function createRole({ name }, actor) {
  const normalizedName = name.trim().toUpperCase();
  if (!ROLE_VALUES.includes(normalizedName)) {
    throw {
      status: 400,
      message: "Role must belong to the official role catalog",
      code: "VALIDATION_ERROR",
      details: { allowedRoles: ROLE_VALUES },
    };
  }

  const existed = await repo.findRoleByName(normalizedName);
  if (existed) throw { status: 409, message: "Role already exists", code: "CONFLICT" };

  const createdRole = await repo.createRole({ name: normalizedName });
  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "role.create",
    description: `Created role ${createdRole.name}`,
    newValue: { id: createdRole.id, name: createdRole.name },
    ipAddress: actor?.ipAddress,
  });

  return roleDto(createdRole);
}

async function updateRole(id, { name }) {
  const currentRole = await getRole(id);
  const normalizedName = name.trim().toUpperCase();

  if (!ROLE_VALUES.includes(normalizedName)) {
    throw {
      status: 400,
      message: "Role must belong to the official role catalog",
      code: "VALIDATION_ERROR",
      details: { allowedRoles: ROLE_VALUES },
    };
  }

  if (currentRole.name === normalizedName) {
    return currentRole;
  }

  throw {
    status: 400,
    message: "Official role names are fixed. Update permissions instead.",
    code: "VALIDATION_ERROR",
  };
}

async function listPermissions() {
  const permissions = await repo.listPermissions();
  return permissions.map(permissionDto);
}

async function listPermissionTree() {
  const permissions = await listPermissions();
  const modules = new Map();

  permissions.forEach((permission) => {
    const moduleKey = permission.moduleKey || permission.resource || "general";
    const moduleName = permission.moduleName || moduleKey;

    if (!modules.has(moduleKey)) {
      modules.set(moduleKey, {
        key: moduleKey,
        name: moduleName,
        sortOrder: permission.sortOrder || 0,
        permissions: [],
      });
    }

    modules.get(moduleKey).permissions.push(permission);
  });

  return [...modules.values()]
    .map((module) => ({
      ...module,
      permissions: module.permissions.sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.key.localeCompare(b.key),
      ),
    }))
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
}

async function replaceRolePermissions(roleId, { permissions }, actor) {
  const role = await repo.getRole(roleId);
  if (!role) throw { status: 404, message: "Role not found", code: "RESOURCE_NOT_FOUND" };

  const uniqueKeys = [...new Set(permissions)];
  const foundPermissions = await repo.findPermissionsByKeys(uniqueKeys);
  const foundKeys = new Set(foundPermissions.map((permission) => permission.key));
  const missing = uniqueKeys.filter((permission) => !foundKeys.has(permission));

  if (missing.length) {
    throw {
      status: 400,
      message: "Permission does not exist in catalog",
      code: "VALIDATION_ERROR",
      details: { missing },
    };
  }

  const nextRole = await repo.replaceRolePermissions(
    roleId,
    foundPermissions.map((permission) => permission.id),
  );

  publishToRole(
    nextRole.name,
    "permission.changed",
    { roleId: nextRole.id, roleCode: nextRole.name, permissions: uniqueKeys },
    actor,
  );

  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "role.permissions.replace",
    description: `Replaced permissions for role ${nextRole.name}`,
    oldValue: { roleId: role.id, roleCode: role.name, permissions: role.permissions.map((item) => item.permission.key) },
    newValue: { roleId: nextRole.id, roleCode: nextRole.name, permissions: uniqueKeys },
    ipAddress: actor?.ipAddress,
  });

  return roleDto(nextRole);
}

async function listUsersByQuery(query = {}) {
  const users = await repo.listUsers(query);
  return users.map(userDto);
}

async function listAuditLogs(query = {}) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const { items, total } = await repo.listAuditLogs({
    ...query,
    skip: (page - 1) * limit,
    take: limit,
  });

  return {
    items: items.map(auditLogDto),
    pagination: pagination(page, limit, total),
  };
}

async function updateUserRole(userId, { roleId }, actor) {
  const role = await repo.getRole(roleId, { includeCustomer: true });
  if (!role) throw { status: 404, message: "Role not found", code: "RESOURCE_NOT_FOUND" };

  const currentUsers = await repo.listUsers();
  const currentUser = currentUsers.find((item) => Number(item.id) === Number(userId));
  const user = await repo.updateUserRole(userId, roleId);
  publishToUser(
    user.id,
    "role.changed",
    { userId: user.id, roleCode: user.role.name },
    actor,
  );

  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "user.role.update",
    description: `Updated role for user ${user.email}`,
    oldValue: currentUser ? userDto(currentUser) : null,
    newValue: userDto(user),
    ipAddress: actor?.ipAddress,
  });

  return userDto(user);
}

async function replaceUserBranches(userId, { branchIds }, actor) {
  const user = await repo.getUserWithRole(userId);
  if (!user) throw { status: 404, message: "User not found", code: "RESOURCE_NOT_FOUND" };

  if (!LEVEL_1_ROLE_VALUES.includes(user.role?.name)) {
    throw {
      status: 400,
      message: "Only level-1 staff roles can be assigned to branches",
      code: "VALIDATION_ERROR",
      details: { allowedRoles: LEVEL_1_ROLE_VALUES },
    };
  }

  const uniqueBranchIds = [...new Set((branchIds || []).map(Number))];
  const foundBranches = await repo.findBranchesByIds(uniqueBranchIds);
  const foundBranchIds = new Set(foundBranches.map((branch) => branch.id));
  const missing = uniqueBranchIds.filter((branchId) => !foundBranchIds.has(branchId));

  if (missing.length) {
    throw {
      status: 400,
      message: "Some branches do not exist or are inactive",
      code: "VALIDATION_ERROR",
      details: { missing },
    };
  }

  const updatedUser = await repo.replaceUserBranches(userId, uniqueBranchIds);
  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "user.branches.replace",
    description: `Updated branch assignment for ${updatedUser.email}`,
    oldValue: userDto(user),
    newValue: userDto(updatedUser),
    ipAddress: actor?.ipAddress,
  });

  publishToUser(
    updatedUser.id,
    "branch.assignment.changed",
    { userId: updatedUser.id, branchIds: uniqueBranchIds },
    actor,
  );

  return userDto(updatedUser);
}

export {
  createRole,
  getRole,
  listAuditLogs,
  listPermissions,
  listPermissionTree,
  listRoles,
  listUsersByQuery,
  replaceRolePermissions,
  replaceUserBranches,
  updateRole,
  updateUserRole,
};
