import * as repo from "@/modules/access-management/repository/access-management.repository.js";
import { publishToRole, publishToUser } from "@/shared/realtime/event-bus.js";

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
  return {
    id: role.id,
    name: role.name,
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
  };
}

async function listRoles() {
  const roles = await repo.listRoles();
  return roles.map(roleDto);
}

async function getRole(id) {
  const role = await repo.getRole(id);
  if (!role) throw { status: 404, message: "Role not found", code: "RESOURCE_NOT_FOUND" };
  return roleDto(role);
}

async function createRole({ name }) {
  const normalizedName = name.trim().toUpperCase();
  const existed = await repo.findRoleByName(normalizedName);
  if (existed) throw { status: 409, message: "Role already exists", code: "CONFLICT" };

  return roleDto(await repo.createRole({ name: normalizedName }));
}

async function updateRole(id, { name }) {
  await getRole(id);
  const normalizedName = name.trim().toUpperCase();
  return roleDto(await repo.updateRole(id, { name: normalizedName }));
}

async function listPermissions() {
  const permissions = await repo.listPermissions();
  return permissions.map(permissionDto);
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

  return roleDto(nextRole);
}

async function listUsers() {
  const users = await repo.listUsers();
  return users.map(userDto);
}

async function updateUserRole(userId, { roleId }, actor) {
  const role = await repo.getRole(roleId);
  if (!role) throw { status: 404, message: "Role not found", code: "RESOURCE_NOT_FOUND" };

  const user = await repo.updateUserRole(userId, roleId);
  publishToUser(
    user.id,
    "role.changed",
    { userId: user.id, roleCode: user.role.name },
    actor,
  );

  return userDto(user);
}

export {
  createRole,
  getRole,
  listPermissions,
  listRoles,
  listUsers,
  replaceRolePermissions,
  updateRole,
  updateUserRole,
};
