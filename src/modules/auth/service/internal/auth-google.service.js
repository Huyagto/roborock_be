import * as repo from "@/modules/auth/repository/auth.repository.js";
import { OAuth2Client } from "google-auth-library";
import env from "@/config/env.js";
import { ROLES } from "@/shared/constants/roles.js";
import { issueTokens } from "./auth-session.service.js";
import { userDto } from "./auth-user.dto.js";

const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);

async function loginWithGoogle({ token }, meta = {}) {
  const ticket = await googleClient.verifyIdToken({
    idToken: token,
    audience: env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();

  if (!payload?.email || !payload.email_verified) {
    throw { status: 401, message: "Google account is not verified" };
  }

  const customerRole = await repo.findRoleByName("CUSTOMER");
  if (!customerRole) {
    throw { status: 500, message: "Default role CUSTOMER not found" };
  }

  if (!payload.sub) {
    throw { status: 401, message: "Google account identifier is missing" };
  }

  const provider = "google";
  const linkedAccount = await repo.findOAuthAccount(provider, payload.sub);
  let user = linkedAccount?.user || await repo.findUserByEmail(payload.email);

  if (user && user.role?.name !== ROLES.CUSTOMER) {
    throw { status: 403, message: "Google login is only available for customer accounts" };
  }

  user = await repo.runTransaction(async (transaction) => {
    let resolvedUser = user;
    if (!resolvedUser) {
      const createdUser = await repo.createUser({
        fullName: payload.name || payload.email,
        email: payload.email,
        password: null,
        roleId: customerRole.id,
      }, transaction);

      await repo.createProfile(
        {
          userId: createdUser.id,
          phone: "",
          address: "",
          isDefault: true,
        },
        transaction
      );
      resolvedUser = createdUser;
    }

    await repo.upsertOAuthAccount({
      userId: resolvedUser.id,
      provider,
      providerUid: payload.sub,
    }, transaction);
    return repo.findUserById(resolvedUser.id);
  });

  const { accessToken, refreshToken } = await issueTokens(user, meta);

  return {
    accessToken,
    refreshToken,
    user: userDto(user),
  };
}

export { loginWithGoogle };
