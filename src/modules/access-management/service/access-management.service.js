import * as repo from "@/modules/access-management/repository/access-management.repository.js";
import bcrypt from "bcryptjs";
import env from "@/config/env.js";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { publishToRole, publishToUser } from "@/shared/realtime/event-bus.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { readErrorLogs } from "@/shared/system/error-log.service.js";
import { pagination } from "@/shared/utils/pagination.js";
import {
  LEVEL_1_ROLE_VALUES,
  ROLE_VALUES,
  ROLES,
  STANDARD_ROLE_ORDER,
} from "@/shared/constants/roles.js";

const ROLE_META = {
  [ROLES.SYSTEM_ADMIN]: { category: "system", label: "System", level: 5 },
  [ROLES.BOD]: { category: "executive", label: "Executive", level: 4 },
  [ROLES.PRODUCT_MANAGER]: { category: "manager", label: "Manager", level: 3 },
  [ROLES.OPERATIONS_MANAGER]: { category: "manager", label: "Manager", level: 3 },
  [ROLES.STORE_SUPERVISOR]: { category: "supervisor", label: "Supervisor", level: 2 },
  [ROLES.POS_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.CUSTOMER_SERVICE_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.TECHNICAL_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.WAREHOUSE_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.CUSTOMER]: { category: "customer", label: "Customer", level: 0 },
};

const BACKUP_DIR = path.resolve(process.cwd(), "storage", "system-backups");

const ROLE_ORDER_MAP = STANDARD_ROLE_ORDER.reduce((map, roleName, index) => {
  map[roleName] = index;
  return map;
}, {});

const REMOVED_ROLE_NAMES = new Set(["HR_MANAGER"]);
const REMOVED_PERMISSION_PREFIXES = ["hr."];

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
  const assignedBranches = (user.branchStaffs || []).map((item) => branchLiteDto(item.branch)).filter(Boolean);
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    status: user.status,
    role: user.role,
    branches: isBranchScopedStaffRole(user.role?.name) ? assignedBranches.slice(0, 1) : assignedBranches,
  };
}

function isBranchScopedStaffRole(roleName) {
  return [...LEVEL_1_ROLE_VALUES, ROLES.STORE_SUPERVISOR].includes(roleName);
}

async function validateSingleBranchAssignmentForRole(roleName, branchIds = []) {
  const uniqueBranchIds = [...new Set((branchIds || []).map(Number).filter(Boolean))];

  if (!isBranchScopedStaffRole(roleName)) {
    if (uniqueBranchIds.length) {
      throw {
        status: 400,
        message: "Only staff or supervisor roles can be assigned to branches",
        code: "VALIDATION_ERROR",
        details: { allowedRoles: [...LEVEL_1_ROLE_VALUES, ROLES.STORE_SUPERVISOR] },
      };
    }

    return [];
  }

  if (uniqueBranchIds.length !== 1) {
    throw {
      status: 400,
      message: "Staff and store supervisor must be assigned to exactly one branch",
      code: "VALIDATION_ERROR",
      details: { requiredCount: 1, roleName },
    };
  }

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

  return uniqueBranchIds;
}

function normalizeBranchText(value) {
  if (typeof value !== "string") return value;

  return value
    .replaceAll("Chi Nh?nh", "Chi Nhánh")
    .replaceAll("Kho Chi Nh?nh", "Kho Chi Nhánh")
    .replaceAll("T?n H?ng", "Tân Hưng")
    .replaceAll("B?n Nghé", "Bến Nghé")
    .replaceAll("Ph??ng", "Phường")
    .replaceAll("Th?nh ph?", "Thành phố")
    .replaceAll("H? Ch? Minh", "Hồ Chí Minh")
    .replaceAll("Nguy?n", "Nguyễn")
    .replaceAll("Th?", "Thị");
}

function branchLiteDto(branch) {
  if (!branch) return null;

  return {
    ...branch,
    name: normalizeBranchText(branch.name),
    address: normalizeBranchText(branch.address),
    city: normalizeBranchText(branch.city),
    district: normalizeBranchText(branch.district),
  };
}

function isRemovedRole(roleName) {
  return REMOVED_ROLE_NAMES.has(String(roleName || "").trim().toUpperCase());
}

function isRemovedPermission(key) {
  return REMOVED_PERMISSION_PREFIXES.some((prefix) => String(key || "").startsWith(prefix));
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

function branchDto(branch) {
  const normalizedBranch = branchLiteDto(branch);

  return {
    id: normalizedBranch.id,
    name: normalizedBranch.name,
    address: normalizedBranch.address,
    city: normalizedBranch.city,
    district: normalizedBranch.district,
    phone: normalizedBranch.phone,
    email: normalizedBranch.email,
    openingHours: normalizedBranch.openingHours,
    zaloUrl: normalizedBranch.zaloUrl,
    mapEmbedUrl: normalizedBranch.mapEmbedUrl,
    storeType: normalizedBranch.storeType,
    sortOrder: normalizedBranch.sortOrder,
    status: normalizedBranch.status,
    latitude: normalizedBranch.latitude == null ? null : Number(normalizedBranch.latitude),
    longitude: normalizedBranch.longitude == null ? null : Number(normalizedBranch.longitude),
    manager: normalizedBranch.manager
      ? {
          id: normalizedBranch.manager.id,
          fullName: normalizedBranch.manager.fullName,
          email: normalizedBranch.manager.email,
        }
      : null,
    warehouses: (normalizedBranch.warehouses || []).map((warehouse) => ({
      id: warehouse.id,
      name: normalizeBranchText(warehouse.name),
      type: warehouse.type,
    })),
    createdAt: normalizedBranch.createdAt,
    updatedAt: normalizedBranch.updatedAt,
  };
}

function loginLogDto(item) {
  const now = Date.now();
  let status = "ACTIVE";
  if (item.revokedAt) status = "REVOKED";
  else if (new Date(item.expiresAt).getTime() <= now) status = "EXPIRED";

  return {
    id: String(item.id),
    status,
    userAgent: item.userAgent,
    ipAddress: item.ipAddress,
    createdAt: item.createdAt,
    revokedAt: item.revokedAt,
    expiresAt: item.expiresAt,
    user: item.user
      ? {
          id: item.user.id,
          fullName: item.user.fullName,
          email: item.user.email,
          role: item.user.role,
        }
      : null,
  };
}

function normalizeOptionalString(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed || null;
}

function branchPayloadDto(payload = {}) {
  const data = {};
  if (Object.hasOwn(payload, "name")) data.name = payload.name?.trim();
  if (Object.hasOwn(payload, "address")) data.address = payload.address?.trim();
  ["city", "district", "phone", "email", "openingHours", "zaloUrl", "mapEmbedUrl"].forEach((field) => {
    if (Object.hasOwn(payload, field)) data[field] = normalizeOptionalString(payload[field]);
  });
  if (Object.hasOwn(payload, "storeType")) data.storeType = payload.storeType;
  if (Object.hasOwn(payload, "sortOrder")) data.sortOrder = payload.sortOrder;
  if (Object.hasOwn(payload, "managerId")) data.managerId = payload.managerId ? Number(payload.managerId) : null;
  if (Object.hasOwn(payload, "status")) data.status = payload.status;
  if (Object.hasOwn(payload, "latitude")) data.latitude = payload.latitude == null ? null : Number(payload.latitude);
  if (Object.hasOwn(payload, "longitude")) data.longitude = payload.longitude == null ? null : Number(payload.longitude);
  return data;
}

function ensureActorCanManageRole(actor, roleName) {
  if (!roleName) return;
  if (isRemovedRole(roleName)) {
    throw {
      status: 400,
      message: "Role is no longer supported",
      code: "VALIDATION_ERROR",
      details: { roleName },
    };
  }
}

function ensureActorCanManageUser(actor, user) {
  const roleName = user?.role?.name;
  if (!roleName) return;
  ensureActorCanManageRole(actor, roleName);
}

function forbiddenSystemAdminMutation(message, details = {}) {
  throw {
    status: 403,
    message,
    code: "SYSTEM_ADMIN_SAFETY_GUARD",
    details,
  };
}

async function ensureSystemAdminContinuity({ actor, targetUser, nextRoleName, nextStatus }) {
  if (!targetUser) return;

  const targetRoleName = targetUser.role?.name;
  const isSelf = Number(actor?.userId) === Number(targetUser.id);
  const removesSystemAdminRole = targetRoleName === ROLES.SYSTEM_ADMIN
    && nextRoleName
    && nextRoleName !== ROLES.SYSTEM_ADMIN;
  const disablesSystemAdmin = targetRoleName === ROLES.SYSTEM_ADMIN
    && nextStatus
    && nextStatus !== "ACTIVE";

  if (isSelf && removesSystemAdminRole) {
    forbiddenSystemAdminMutation("You cannot remove your own System Admin role", { userId: targetUser.id });
  }
  if (isSelf && disablesSystemAdmin) {
    forbiddenSystemAdminMutation("You cannot disable your own System Admin account", { userId: targetUser.id });
  }
  if (!removesSystemAdminRole && !disablesSystemAdmin) return;

  const users = await repo.listUsers({ scope: "all" });
  const activeSystemAdmins = users.filter(
    (user) => user.role?.name === ROLES.SYSTEM_ADMIN && user.status === "ACTIVE",
  );
  if (activeSystemAdmins.length <= 1) {
    forbiddenSystemAdminMutation("At least one active System Admin account is required", {
      userId: targetUser.id,
      activeSystemAdminCount: activeSystemAdmins.length,
    });
  }
}

function topologicalSortTables(tableNames, dependencies) {
  const names = [...new Set(tableNames)];
  const incoming = new Map(names.map((name) => [name, 0]));
  const outgoing = new Map(names.map((name) => [name, new Set()]));

  dependencies.forEach((item) => {
    const tableName = item.table_name || item.tableName;
    const dependsOn = item.depends_on || item.dependsOn;
    if (!incoming.has(tableName) || !incoming.has(dependsOn)) return;
    if (outgoing.get(dependsOn).has(tableName)) return;
    outgoing.get(dependsOn).add(tableName);
    incoming.set(tableName, incoming.get(tableName) + 1);
  });

  const queue = names.filter((name) => incoming.get(name) === 0);
  const result = [];

  while (queue.length) {
    const current = queue.shift();
    result.push(current);
    outgoing.get(current).forEach((next) => {
      incoming.set(next, incoming.get(next) - 1);
      if (incoming.get(next) === 0) queue.push(next);
    });
  }

  return result.length === names.length ? result : names;
}

async function ensureBackupDir() {
  await mkdir(BACKUP_DIR, { recursive: true });
}

async function listRoles() {
  const roles = await repo.listRoles();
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

async function listStaffChangeHistory(query = {}) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const trackedActions = [
    "user.create",
    "user.profile.update",
    "user.role.update",
    "user.branches.replace",
  ];

  const { items, total } = await repo.listAuditLogs({
    ...query,
    actions: trackedActions,
    skip: (page - 1) * limit,
    take: limit,
  });

  return {
    items: items.map(auditLogDto),
    pagination: pagination(page, limit, total),
  };
}

async function listBranches() {
  const branches = await repo.listBranchesDetailed();
  return branches.map(branchDto);
}

async function getBranch(id) {
  const branch = await repo.getBranch(id);
  if (!branch) throw { status: 404, message: "Branch not found", code: "RESOURCE_NOT_FOUND" };
  return branchDto(branch);
}

async function validateBranchManager(managerId, excludeBranchId) {
  if (!managerId) return;
  const [manager, managedBranch] = await Promise.all([
    repo.getUserWithRole(managerId),
    repo.findBranchByManagerId(managerId, excludeBranchId),
  ]);
  if (!manager || manager.role?.name !== ROLES.STORE_SUPERVISOR) {
    throw {
      status: 400,
      code: "INVALID_BRANCH_MANAGER",
      message: "Quản lý chi nhánh phải có vai trò Supervisor.",
    };
  }
  if (managedBranch) {
    throw {
      status: 409,
      code: "BRANCH_MANAGER_ALREADY_ASSIGNED",
      message: `Supervisor này đang quản lý chi nhánh ${managedBranch.name}.`,
      details: { branchId: managedBranch.id, branchName: managedBranch.name },
    };
  }
}

async function createBranch(payload, actor) {
  const branchData = branchPayloadDto(payload);
  await validateBranchManager(branchData.managerId);

  const createdBranch = await repo.createBranch(branchData);
  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "branch.create",
    description: `Created branch ${createdBranch.name}`,
    newValue: branchDto(createdBranch),
    ipAddress: actor?.ipAddress,
  });

  return branchDto(createdBranch);
}

async function updateBranch(id, payload, actor) {
  const currentBranch = await repo.listBranchesDetailed().then((items) => items.find((item) => Number(item.id) === Number(id)));
  if (!currentBranch) throw { status: 404, message: "Branch not found", code: "RESOURCE_NOT_FOUND" };

  const branchData = branchPayloadDto(payload);
  await validateBranchManager(branchData.managerId, id);
  const updatedBranch = await repo.updateBranch(id, branchData);
  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "branch.update",
    description: `Updated branch ${updatedBranch.name}`,
    oldValue: branchDto(currentBranch),
    newValue: branchDto(updatedBranch),
    ipAddress: actor?.ipAddress,
  });

  return branchDto(updatedBranch);
}

async function listLoginLogs(query = {}) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const { items, total } = await repo.listLoginLogs({
    ...query,
    skip: (page - 1) * limit,
    take: limit,
  });

  return {
    items: items.map(loginLogDto),
    pagination: pagination(page, limit, total),
  };
}

async function listErrorLogs(query = {}) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 50);
  const allItems = await readErrorLogs();
  const filteredItems = allItems.filter((item) => {
    const createdAt = item.createdAt ? new Date(item.createdAt) : null;
    if (!createdAt || Number.isNaN(createdAt.getTime())) return !query.from && !query.to;
    if (query.from && createdAt < query.from) return false;
    if (query.to && createdAt > query.to) return false;
    return true;
  });
  const start = (page - 1) * limit;
  const items = filteredItems.slice(start, start + limit);
  return {
    items,
    pagination: pagination(page, limit, filteredItems.length),
  };
}

async function listSystemBackups() {
  await ensureBackupDir();
  const files = await readdir(BACKUP_DIR);
  const backups = await Promise.all(
    files
      .filter((fileName) => fileName.endsWith(".json"))
      .map(async (fileName) => {
        const filePath = path.join(BACKUP_DIR, fileName);
        const fileStat = await stat(filePath);
        return {
          fileName,
          sizeBytes: fileStat.size,
          createdAt: fileStat.birthtime,
          updatedAt: fileStat.mtime,
        };
      }),
  );

  return backups.sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
}

async function createSystemBackup(actor) {
  await ensureBackupDir();

  const tableNames = (await repo.listPublicTables()).map((item) => item.table_name || item.tableName);
  const dependencies = await repo.listTableDependencies();
  const orderedTables = topologicalSortTables(tableNames, dependencies);
  const tables = {};

  for (const tableName of orderedTables) {
    tables[tableName] = await repo.listTableRows(tableName);
  }

  const snapshot = {
    meta: {
      version: 1,
      createdAt: new Date().toISOString(),
      createdBy: actor?.userId || null,
      tableCount: orderedTables.length,
    },
    tables,
  };

  const fileName = `system-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  const filePath = path.join(BACKUP_DIR, fileName);
  await writeFile(filePath, JSON.stringify(snapshot, null, 2), "utf8");

  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "system.backup.create",
    description: `Created system backup ${fileName}`,
    newValue: { fileName, tableCount: orderedTables.length },
    ipAddress: actor?.ipAddress,
  });

  return {
    fileName,
    filePath,
    tableCount: orderedTables.length,
    createdAt: snapshot.meta.createdAt,
  };
}

async function restoreSystemBackup({ fileName }, actor) {
  await ensureBackupDir();
  const filePath = path.join(BACKUP_DIR, fileName);
  const snapshot = JSON.parse(await readFile(filePath, "utf8"));
  const tableNames = Object.keys(snapshot.tables || {});
  const dependencies = await repo.listTableDependencies();
  const orderedTables = topologicalSortTables(tableNames, dependencies);

  await repo.truncateTables([...orderedTables].reverse());

  for (const tableName of orderedTables) {
    const rows = snapshot.tables?.[tableName] || [];
    for (const row of rows) {
      await repo.insertTableRow(tableName, row);
    }
    await repo.syncTableSequence(tableName);
  }

  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "system.backup.restore",
    description: `Restored system backup ${fileName}`,
    newValue: { fileName, tableCount: orderedTables.length },
    ipAddress: actor?.ipAddress,
  });

  return {
    fileName,
    restoredAt: new Date().toISOString(),
    tableCount: orderedTables.length,
  };
}

async function updateUserRole(userId, { roleId }, actor) {
  const role = await repo.getRole(roleId, { includeCustomer: true });
  if (!role) throw { status: 404, message: "Role not found", code: "RESOURCE_NOT_FOUND" };
  ensureActorCanManageRole(actor, role.name);

  const currentUsers = await repo.listUsers();
  const currentUser = currentUsers.find((item) => Number(item.id) === Number(userId));
  ensureActorCanManageUser(actor, currentUser);
  await ensureSystemAdminContinuity({ actor, targetUser: currentUser, nextRoleName: role.name });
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

async function createUser(payload, actor) {
  const role = await repo.getRole(payload.roleId, { includeCustomer: true });
  if (!role) throw { status: 404, message: "Role not found", code: "RESOURCE_NOT_FOUND" };
  ensureActorCanManageRole(actor, role.name);

  const existedUsers = await repo.listUsers({ scope: "all" });
  if (existedUsers.some((item) => String(item.email).toLowerCase() === String(payload.email).trim().toLowerCase())) {
    throw { status: 409, message: "Email already exists", code: "CONFLICT" };
  }

  const validatedBranchIds = await validateSingleBranchAssignmentForRole(role.name, payload.branchIds || []);
  const hashedPassword = await bcrypt.hash(payload.password, Number(env.BCRYPT_SALT_ROUNDS));
  let createdUser = await repo.createUser({
    fullName: payload.fullName.trim(),
    email: payload.email.trim().toLowerCase(),
    password: hashedPassword,
    roleId: payload.roleId,
    status: payload.status,
  });

  if (validatedBranchIds.length) {
    createdUser = await repo.replaceUserBranches(createdUser.id, validatedBranchIds);
  }

  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "user.create",
    description: `Created user ${createdUser.email}`,
    newValue: userDto(createdUser),
    ipAddress: actor?.ipAddress,
  });

  return userDto(createdUser);
}

async function updateUserProfile(userId, payload, actor) {
  const currentUser = await repo.getUserWithRole(userId);
  if (!currentUser) throw { status: 404, message: "User not found", code: "RESOURCE_NOT_FOUND" };
  ensureActorCanManageUser(actor, currentUser);
  await ensureSystemAdminContinuity({ actor, targetUser: currentUser, nextStatus: payload.status });

  const data = {};
  if (payload.fullName !== undefined) data.fullName = payload.fullName.trim();
  if (payload.email !== undefined) {
    const nextEmail = payload.email.trim().toLowerCase();
    const existedUsers = await repo.listUsers({ scope: "all" });
    const conflict = existedUsers.find((item) => Number(item.id) !== Number(userId) && String(item.email).toLowerCase() === nextEmail);
    if (conflict) throw { status: 409, message: "Email already exists", code: "CONFLICT" };
    data.email = nextEmail;
  }
  if (payload.status !== undefined) data.status = payload.status;
  if (payload.password !== undefined) {
    data.password = await bcrypt.hash(payload.password, Number(env.BCRYPT_SALT_ROUNDS));
  }

  const updatedUser = await repo.updateUserProfile(userId, data);

  publishToUser(
    updatedUser.id,
    "profile.changed",
    { userId: updatedUser.id, status: updatedUser.status, email: updatedUser.email },
    actor,
  );

  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "user.profile.update",
    description: `Updated profile for user ${updatedUser.email}`,
    oldValue: userDto(currentUser),
    newValue: userDto(updatedUser),
    ipAddress: actor?.ipAddress,
  });

  return userDto(updatedUser);
}

async function replaceUserBranches(userId, { branchIds }, actor) {
  const user = await repo.getUserWithRole(userId);
  if (!user) throw { status: 404, message: "User not found", code: "RESOURCE_NOT_FOUND" };
  ensureActorCanManageUser(actor, user);
  const validatedBranchIds = await validateSingleBranchAssignmentForRole(user.role?.name, branchIds || []);
  const updatedUser = await repo.replaceUserBranches(userId, validatedBranchIds);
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
    { userId: updatedUser.id, branchIds: validatedBranchIds },
    actor,
  );

  return userDto(updatedUser);
}

export {
  createBranch,
  createUser,
  createRole,
  createSystemBackup,
  getRole,
  getBranch,
  listBranches,
  listErrorLogs,
  listLoginLogs,
  listAuditLogs,
  listStaffChangeHistory,
  listPermissions,
  listPermissionTree,
  listRoles,
  listSystemBackups,
  listUsersByQuery,
  replaceRolePermissions,
  replaceUserBranches,
  restoreSystemBackup,
  updateBranch,
  updateRole,
  updateUserProfile,
  updateUserRole,
};
