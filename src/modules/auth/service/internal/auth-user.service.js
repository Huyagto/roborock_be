import * as repo from "@/modules/auth/repository/auth.repository.js";
import { userDto } from "./auth-user.dto.js";
import { remember } from "@/shared/cache/memory-cache.js";

async function getCurrentUser(userId) {
  const numericUserId = Number(userId);
  const user = await remember(`auth:user:${numericUserId}`, () => repo.findUserById(numericUserId), 5_000);
  if (!user || user.deletedAt) {
    throw { status: 404, message: "User not found" };
  }

  if (user.status !== "ACTIVE") {
    throw { status: 403, message: "Account is not active" };
  }

  return userDto(user);
}

export { getCurrentUser };
