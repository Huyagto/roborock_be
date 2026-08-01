import prisma from "@/config/prisma.js";

const userWithAccess = {
  profiles: true,
  role: {
    include: {
      permissions: {
        include: { permission: true },
      },
    },
  },
  permissions: {
    include: { permission: true },
  },
};

async function findUserByEmail(email) {
  return prisma.user.findUnique({ where: { email }, include: userWithAccess });
}

async function findUserById(id) {
  return prisma.user.findUnique({ where: { id }, include: userWithAccess });
}

async function findUserByPhone(phone) {
  return prisma.user.findFirst({
    where: { profiles: { some: { phone } } },
    include: userWithAccess,
  });
}

async function findRoleByName(name) {
  return prisma.role.findUnique({ where: { name } });
}

async function findOAuthAccount(provider, providerUid) {
  return prisma.oAuthAccount.findUnique({
    where: { uq_oauth_provider_uid: { provider, providerUid } },
    include: { user: { include: userWithAccess } },
  });
}

async function upsertOAuthAccount({ userId, provider, providerUid }, client = prisma) {
  return client.oAuthAccount.upsert({
    where: { uq_oauth_provider_uid: { provider, providerUid } },
    update: { userId },
    create: { userId, provider, providerUid },
  });
}

async function runTransaction(callback) {
  return prisma.$transaction(callback);
}

async function createUser(data, client = prisma) {
  return client.user.create({ data });
}

async function createProfile(data, client = prisma) {
  return client.profile.create({ data });
}

async function updateUser(id, data, client = prisma) {
  return client.user.update({ where: { id }, data });
}

async function createRefreshToken(data) {
  return prisma.refreshToken.create({ data });
}

async function findActiveRefreshToken(tokenHash) {
  return prisma.refreshToken.findFirst({
    where: {
      tokenHash,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: {
      user: { include: userWithAccess },
    },
  });
}

async function revokeRefreshToken(tokenHash) {
  return prisma.refreshToken.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

async function revokeAllRefreshTokens(userId, client = prisma) {
  return client.refreshToken.updateMany({
    where: {
      userId: Number(userId),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

async function invalidatePasswordResetCodes(userId, usedAt, client = prisma) {
  return client.passwordResetCode.updateMany({
    where: { userId: Number(userId), usedAt: null },
    data: { usedAt },
  });
}

async function createPasswordResetCode(data, client = prisma) {
  return client.passwordResetCode.create({ data });
}

async function findLatestValidPasswordResetCode(userId, now = new Date()) {
  return prisma.passwordResetCode.findFirst({
    where: {
      userId: Number(userId),
      usedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
  });
}

async function consumePasswordResetCode(id, usedAt, client = prisma) {
  return client.passwordResetCode.updateMany({
    where: { id: Number(id), usedAt: null, expiresAt: { gt: usedAt } },
    data: { usedAt },
  });
}

export {
  findUserByEmail,
  findUserById,
  findUserByPhone,
  findRoleByName,
  findOAuthAccount,
  upsertOAuthAccount,
  runTransaction,
  createUser,
  createProfile,
  updateUser,
  createRefreshToken,
  findActiveRefreshToken,
  revokeRefreshToken,
  revokeAllRefreshTokens,
  invalidatePasswordResetCodes,
  createPasswordResetCode,
  findLatestValidPasswordResetCode,
  consumePasswordResetCode,
};
