import bcrypt from "bcryptjs";
import * as repo from "../repository/auth.repository.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../../../config/jwt.js";
import env from "../../../config/env.js";

const ROLE_GROUPS = {
  customer: ["CUSTOMER"],
  staff: ["STAFF"],
  admin: ["SYSTEM_ADMIN", "STORE_MANAGER", "WAREHOUSE_MANAGER"],
};

function generateTokens(user) {
  return {
    accessToken: signAccessToken({
      sub: user.id,
      role: user.role.name,
    }),
    refreshToken: signRefreshToken({
      sub: user.id,
    }),
  };
}

async function register({ fullName, email, password }) {
  const existingUser = await repo.findUserByEmail(email);
  if (existingUser) {
    throw { status: 409, message: "Email already registered" };
  }

  const customerRole = await repo.findRoleByName("CUSTOMER");
  if (!customerRole) {
    throw { status: 500, message: "Default role CUSTOMER not found" };
  }

  const hashed = await bcrypt.hash(password, Number(env.BCRYPT_SALT_ROUNDS));
  const user = await repo.createUser({
    fullName,
    email,
    password: hashed,
    roleId: customerRole.id,
  });

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: customerRole.name,
  };
}

async function loginAs(group, { email, password }) {
  const allowedRoles = ROLE_GROUPS[group];
  const user = await repo.findUserByEmail(email);

  if (!user || !allowedRoles.includes(user.role.name)) {
    throw { status: 401, message: "Invalid credentials" };
  }

  if (user.status !== "ACTIVE") {
    throw { status: 403, message: "Account is not active" };
  }

  if (!user.password) {
    throw { status: 400, message: "This account uses social login" };
  }

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) {
    throw { status: 401, message: "Invalid credentials" };
  }

  const { accessToken, refreshToken } = generateTokens(user);

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role.name,
    },
  };
}

async function refreshAccessToken(refreshToken) {
  let payload;

  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw { status: 401, message: "Invalid refresh token" };
  }

  const user = await repo.findUserById(Number(payload.sub));
  if (!user) {
    throw { status: 401, message: "Invalid refresh token" };
  }

  if (user.status !== "ACTIVE") {
    throw { status: 403, message: "Account is not active" };
  }

  return {
    accessToken: signAccessToken({
      sub: user.id,
      role: user.role.name,
    }),
  };
}

async function logout(refreshToken) {
  return Boolean(refreshToken);
}

async function logoutAll(userId) {
  return Boolean(userId);
}

export {
  register,
  loginAs,
  refreshAccessToken,
  logout,
  logoutAll,
};
