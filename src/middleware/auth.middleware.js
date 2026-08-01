import { verifyAccessToken } from "@/config/jwt.js";
import prisma from "@/config/prisma.js";
import errorResponse from "@/shared/responses/error.js";
import { remember } from "@/shared/cache/memory-cache.js";

async function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;

  if (!auth || !auth.startsWith("Bearer ")) {
    return errorResponse(res, 401, "Unauthorized");
  }

  try {
    const token = auth.split(" ")[1];
    const payload = verifyAccessToken(token);
    const userId = Number(payload.sub);
    const user = await remember(`auth:access:${userId}`, () => prisma.user.findFirst({
      where: {
        id: userId,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: {
        id: true,
        role: {
          select: {
            name: true,
            permissions: {
              select: { permission: { select: { key: true } } },
            },
          },
        },
        permissions: {
          select: { permission: { select: { key: true } } },
        },
      },
    }), 5_000);

    if (!user) {
      return errorResponse(res, 401, "Invalid token");
    }

    const rolePermissions = user.role?.permissions?.map((item) => item.permission.key) || [];
    const userPermissions = user.permissions?.map((item) => item.permission.key) || [];

    req.user = {
      id: user.id,
      role: user.role.name,
      permissions: [...new Set([...rolePermissions, ...userPermissions])],
    };

    next();
  } catch {
    return errorResponse(res, 401, "Invalid token");
  }
}

export default authMiddleware;
