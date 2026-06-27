import errorResponse from "@/shared/responses/error.js";

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const userRole = req.user?.role;
    if (!userRole) {
      return errorResponse(res, 401, "Unauthorized", null, "UNAUTHORIZED");
    }
    if (!allowedRoles.includes(userRole)) {
      return errorResponse(res, 403, "Forbidden", { allowedRoles }, "FORBIDDEN");
    }
    next();
  };
}

export default requireRole;
