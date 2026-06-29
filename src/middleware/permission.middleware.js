import errorResponse from "@/shared/responses/error.js";

function requirePermission(...requiredPermissions) {
  return (req, res, next) => {
    const userPermissions = req.user?.permissions || [];

    if (!req.user) {
      return errorResponse(res, 401, "Unauthorized", null, "UNAUTHORIZED");
    }

    const allowed = requiredPermissions.every((permission) => userPermissions.includes(permission));

    if (!allowed) {
      return errorResponse(
        res,
        403,
        "Forbidden",
        { requiredPermissions },
        "PERMISSION_DENIED",
      );
    }

    return next();
  };
}

export default requirePermission;
