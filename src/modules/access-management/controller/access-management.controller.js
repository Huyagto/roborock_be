import * as service from "@/modules/access-management/service/access-management.service.js";
import success from "@/shared/responses/success.js";

const ok = (res, message, data) => success(res, 200, message, data);
const created = (res, message, data) => success(res, 201, message, data);

function actorFrom(req) {
  return { userId: req.user.id, roleCode: req.user.role };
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
    return created(res, "Role created successfully", await service.createRole(req.validated));
  } catch (err) {
    next(err);
  }
}

async function updateRole(req, res, next) {
  try {
    return ok(res, "Role updated successfully", await service.updateRole(req.params.id, req.validated));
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
    return ok(res, "Users retrieved successfully", await service.listUsers());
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
