import * as service from "@/modules/access-management/service/access-management.service.js";
import success from "@/shared/responses/success.js";

const ok = (res, message, data) => success(res, 200, message, data);
const created = (res, message, data) => success(res, 201, message, data);

function actorFrom(req) {
  return { userId: req.user.id, roleCode: req.user.role, ipAddress: req.ip };
}

async function listRoles(req, res, next) {
  try {
    return ok(res, "Roles retrieved successfully", await service.listRoles());
  } catch (err) {
    next(err);
  }
}

async function getRole(req, res, next) {
  try {
    return ok(res, "Role retrieved successfully", await service.getRole(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function createRole(req, res, next) {
  try {
    return created(res, "Role created successfully", await service.createRole(req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateRole(req, res, next) {
  try {
    return ok(res, "Role updated successfully", await service.updateRole(req.params.id, req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listPermissions(req, res, next) {
  try {
    return ok(res, "Permissions retrieved successfully", await service.listPermissions());
  } catch (err) {
    next(err);
  }
}

async function listPermissionTree(req, res, next) {
  try {
    return ok(res, "Permission tree retrieved successfully", await service.listPermissionTree());
  } catch (err) {
    next(err);
  }
}

async function replaceRolePermissions(req, res, next) {
  try {
    return ok(
      res,
      "Role permissions updated successfully",
      await service.replaceRolePermissions(req.params.id, req.validated, actorFrom(req)),
    );
  } catch (err) {
    next(err);
  }
}

async function listUsers(req, res, next) {
  try {
    return ok(res, "Users retrieved successfully", await service.listUsersByQuery(req.validated || {}));
  } catch (err) {
    next(err);
  }
}

async function createUser(req, res, next) {
  try {
    return created(res, "User created successfully", await service.createUser(req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    return ok(res, "Audit logs retrieved successfully", await service.listAuditLogs(req.validated));
  } catch (err) {
    next(err);
  }
}

async function updateUserRole(req, res, next) {
  try {
    return ok(
      res,
      "User role updated successfully",
      await service.updateUserRole(req.params.id, req.validated, actorFrom(req)),
    );
  } catch (err) {
    next(err);
  }
}

async function replaceUserBranches(req, res, next) {
  try {
    return ok(
      res,
      "User branch assignments updated successfully",
      await service.replaceUserBranches(req.params.id, req.validated, actorFrom(req)),
    );
  } catch (err) {
    next(err);
  }
}

async function updateUserProfile(req, res, next) {
  try {
    return ok(
      res,
      "User profile updated successfully",
      await service.updateUserProfile(req.params.id, req.validated, actorFrom(req)),
    );
  } catch (err) {
    next(err);
  }
}

async function listBranches(req, res, next) {
  try {
    return ok(res, "Branches retrieved successfully", await service.listBranches());
  } catch (err) {
    next(err);
  }
}

async function getBranch(req, res, next) {
  try {
    return ok(res, "Branch retrieved successfully", await service.getBranch(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function createBranch(req, res, next) {
  try {
    return created(res, "Branch created successfully", await service.createBranch(req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateBranch(req, res, next) {
  try {
    return ok(res, "Branch updated successfully", await service.updateBranch(req.params.id, req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listLoginLogs(req, res, next) {
  try {
    return ok(res, "Login logs retrieved successfully", await service.listLoginLogs(req.validated));
  } catch (err) {
    next(err);
  }
}

async function listActivityLogs(req, res, next) {
  try {
    return ok(res, "Activity logs retrieved successfully", await service.listAuditLogs(req.validated));
  } catch (err) {
    next(err);
  }
}

async function listStaffChangeHistory(req, res, next) {
  try {
    return ok(res, "Staff change history retrieved successfully", await service.listStaffChangeHistory(req.validated));
  } catch (err) {
    next(err);
  }
}

async function listErrorLogs(req, res, next) {
  try {
    return ok(res, "Error logs retrieved successfully", await service.listErrorLogs(req.validated));
  } catch (err) {
    next(err);
  }
}

async function listSystemBackups(req, res, next) {
  try {
    return ok(res, "System backups retrieved successfully", await service.listSystemBackups());
  } catch (err) {
    next(err);
  }
}

async function createSystemBackup(req, res, next) {
  try {
    return created(res, "System backup created successfully", await service.createSystemBackup(actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function restoreSystemBackup(req, res, next) {
  try {
    return ok(res, "System backup restored successfully", await service.restoreSystemBackup(req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

export {
  createBranch,
  createRole,
  createSystemBackup,
  getRole,
  getBranch,
  listActivityLogs,
  listAuditLogs,
  listBranches,
  listErrorLogs,
  listLoginLogs,
  listPermissionTree,
  listPermissions,
  listRoles,
  listStaffChangeHistory,
  listSystemBackups,
  listUsers,
  createUser,
  replaceUserBranches,
  replaceRolePermissions,
  restoreSystemBackup,
  updateBranch,
  updateRole,
  updateUserProfile,
  updateUserRole,
};
