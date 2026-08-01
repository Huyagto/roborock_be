import * as repo from "@/modules/access-management/repository/access-management.repository.js";
import { publishToRole } from "@/shared/realtime/event-bus.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLE_VALUES, ROLES } from "@/shared/constants/roles.js";
import { invalidatePrefix, remember } from "@/shared/cache/memory-cache.js";

import {
  isRemovedPermission,
  isRemovedRole,
  permissionDto,
  roleDto,
} from "./access-management.helpers.js";

async function listRoles() {
  const roles = await remember("access:roles", () => repo.listRoles(), 60_000, 120_000);
  return roles
    .filter((role) => !isRemovedRole(role.name))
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
  invalidatePrefix("access:roles");
  invalidatePrefix("auth:access:");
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
  return permissions
    .filter((permission) => !isRemovedPermission(permission.key))
    .map(permissionDto);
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
  if (role.name === ROLES.SYSTEM_ADMIN) {
    forbiddenSystemAdminMutation("System Admin permissions are protected and cannot be changed", { roleId: role.id });
  }
  if (isRemovedRole(role.name)) {
    throw {
      status: 400,
      message: "Role is no longer supported",
      code: "VALIDATION_ERROR",
      details: { roleName: role.name },
    };
  }

  const uniqueKeys = [...new Set(permissions)];
  const removedKeys = uniqueKeys.filter((permission) => isRemovedPermission(permission));
  if (removedKeys.length) {
    throw {
      status: 400,
      message: "Some permissions are no longer supported",
      code: "VALIDATION_ERROR",
      details: { removedKeys },
    };
  }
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
  invalidatePrefix("access:roles");
  invalidatePrefix("auth:access:");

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

export {
  createRole,
  getRole,
  listPermissionTree,
  listPermissions,
  listRoles,
  replaceRolePermissions,
  updateRole,
};

