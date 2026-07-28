import bcrypt from "bcryptjs";
import * as repo from "@/modules/auth/repository/auth.repository.js";
import env from "@/config/env.js";

async function register({ fullName, email, password, phone }) {
  const existingUser = await repo.findUserByEmail(email);
  if (existingUser) {
    throw { status: 409, message: "Email already registered" };
  }

  const customerRole = await repo.findRoleByName("CUSTOMER");
  if (!customerRole) {
    throw { status: 500, message: "Default role CUSTOMER not found" };
  }

  const hashed = await bcrypt.hash(password, Number(env.BCRYPT_SALT_ROUNDS));
  const user = await repo.runTransaction(async (transaction) => {
    const createdUser = await repo.createUser({
      fullName,
      email,
      password: hashed,
      roleId: customerRole.id,
    }, transaction);

    await repo.createProfile({
      userId: createdUser.id,
      phone,
      address: "",
      isDefault: true,
    }, transaction);

    return createdUser;
  });

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: customerRole.name,
  };
}

export { register };
