import * as repo from "@/modules/access-management/repository/access-management.repository.js";
import bcrypt from "bcryptjs";
import env from "@/config/env.js";
import { publishToUser } from "@/shared/realtime/event-bus.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { invalidate, invalidatePrefix } from "@/shared/cache/memory-cache.js";
import {
  LEVEL_1_ROLE_VALUES,
  ROLES,
} from "@/shared/constants/roles.js";

import {
  isBranchScopedStaffRole,
  isRemovedRole,
  userDto,
} from "./access-management.helpers.js";

function invalidateUserCaches(userId) {
  invalidatePrefix("access:users:");
  if (userId) {
    invalidate(`auth:user:${Number(userId)}`);
    invalidate(`auth:access:${Number(userId)}`);
  }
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

async function updateUserRole(userId, { roleId }, actor) {
  const role = await repo.getRole(roleId, { includeCustomer: true });
  if (!role) throw { status: 404, message: "Role not found", code: "RESOURCE_NOT_FOUND" };
  ensureActorCanManageRole(actor, role.name);

  const currentUsers = await repo.listUsers();
  const currentUser = currentUsers.find((item) => Number(item.id) === Number(userId));
  ensureActorCanManageUser(actor, currentUser);
  await ensureSystemAdminContinuity({ actor, targetUser: currentUser, nextRoleName: role.name });
  const user = await repo.updateUserRole(userId, roleId);
  invalidateUserCaches(user.id);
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
  invalidateUserCaches(createdUser.id);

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
  invalidateUserCaches(updatedUser.id);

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
  invalidateUserCaches(updatedUser.id);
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
  createUser,
  replaceUserBranches,
  updateUserProfile,
  updateUserRole,
};

