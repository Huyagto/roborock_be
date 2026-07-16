import { verifyAccessToken } from "@/config/jwt.js";
import prisma from "@/config/prisma.js";

async function optionalAuthMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  req.user = null;

  if (!auth?.startsWith("Bearer ")) return next();

  try {
    const payload = verifyAccessToken(auth.slice(7));
    const user = await prisma.user.findFirst({
      where: { id: Number(payload.sub), status: "ACTIVE", deletedAt: null },
      select: { id: true, role: { select: { name: true } } },
    });
    if (user) req.user = { id: user.id, role: user.role?.name || null };
  } catch {
    // Optional authentication deliberately treats invalid tokens as anonymous.
  }

  return next();
}

export default optionalAuthMiddleware;
