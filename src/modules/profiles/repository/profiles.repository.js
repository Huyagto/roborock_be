import prisma from "@/config/prisma.js";

async function findAllByUser(userId) {
  return prisma.profile.findMany({
    where: { userId: Number(userId) },
    orderBy: [{ isDefault: "desc" }, { id: "asc" }],
  });
}

async function findById(id) {
  return prisma.profile.findUnique({
    where: { id: Number(id) },
  });
}

async function findDefaultByUser(userId) {
  return prisma.profile.findFirst({
    where: { userId: Number(userId), isDefault: true },
  });
}

async function create(data, db = prisma) {
  return db.profile.create({ data });
}

async function update(id, data, db = prisma) {
  return db.profile.update({
    where: { id: Number(id) },
    data,
  });
}

async function remove(id) {
  return prisma.profile.delete({
    where: { id: Number(id) },
  });
}

async function clearDefault(userId, db = prisma) {
  return db.profile.updateMany({
    where: { userId: Number(userId) },
    data: { isDefault: false },
  });
}

function runTransaction(callback) {
  return prisma.$transaction(callback);
}

async function countByUser(userId) {
  return prisma.profile.count({
    where: { userId: Number(userId) },
  });
}

export {
  findAllByUser,
  findById,
  findDefaultByUser,
  create,
  update,
  remove,
  clearDefault,
  countByUser,
  runTransaction,
};
