import prisma from "@/config/prisma.js";

const userWithAccess = {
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

async function findRoleByName(name) {
  return prisma.role.findUnique({ where: { name } });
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

async function updateUser(id, data) {
  return prisma.user.update({ where: { id }, data });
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

async function revokeAllRefreshTokens(userId) {
  return prisma.refreshToken.updateMany({
    where: {
      userId: Number(userId),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

export {
  findUserByEmail,
  findUserById,
  findRoleByName,
  runTransaction,
  createUser,
  createProfile,
  updateUser,
  createRefreshToken,
  findActiveRefreshToken,
  revokeRefreshToken,
  revokeAllRefreshTokens,
};
