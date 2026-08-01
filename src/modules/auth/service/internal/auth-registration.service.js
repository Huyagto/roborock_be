import bcrypt from "bcryptjs";
import * as repo from "@/modules/auth/repository/auth.repository.js";
import env from "@/config/env.js";
import { consumePhoneOtp, requestPhoneOtp } from "./auth-phone-otp.service.js";

async function requestRegistrationOtp({ email, phone }) {
  const [existingEmail, existingPhone] = await Promise.all([
    repo.findUserByEmail(email),
    repo.findUserByPhone(phone),
  ]);
  if (existingEmail) throw { status: 409, message: "Email đã được đăng ký." };
  if (existingPhone) throw { status: 409, message: "Số điện thoại đã được đăng ký." };
  return requestPhoneOtp({ phone, purpose: "registration" });
}

async function register({ fullName, email, password, phone, otpCode }) {
  const existingUser = await repo.findUserByEmail(email);
  if (existingUser) {
    throw { status: 409, message: "Email already registered" };
  }
  if (await repo.findUserByPhone(phone)) {
    throw { status: 409, message: "Số điện thoại đã được đăng ký." };
  }
  await consumePhoneOtp({ phone, purpose: "registration", code: otpCode });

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

export { register, requestRegistrationOtp };
