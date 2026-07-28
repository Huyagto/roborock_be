import * as repo from "@/modules/auth/repository/auth.repository.js";
import { userDto } from "./auth-user.dto.js";

async function getCurrentUser(userId) {
  const user = await repo.findUserById(Number(userId));
  if (!user || user.deletedAt) {
    throw { status: 404, message: "User not found" };
  }

  if (user.status !== "ACTIVE") {
    throw { status: 403, message: "Account is not active" };
  }

  return userDto(user);
}

export { getCurrentUser };
