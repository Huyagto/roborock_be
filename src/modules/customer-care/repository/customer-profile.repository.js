import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";

async function listCustomers({ search }) {
  return prisma.user.findMany({
    where: {
      role: { name: "CUSTOMER" },
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
              { profiles: { some: { phone: { contains: search, mode: "insensitive" } } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      profiles: {
        select: {
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
        take: 1,
      },
      orders: { select: { id: true, totalAmount: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 3 },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function getCustomerById(id) {
  return prisma.user.findFirst({
    where: {
      id: Number(id),
      role: { name: "CUSTOMER" },
      deletedAt: null,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      profiles: {
        select: {
          id: true,
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
      },
    },
  });
}

async function createCustomer({ fullName, email, phone, address, status, password }) {
  const customerRole = await prisma.role.findUnique({
    where: { name: ROLES.CUSTOMER },
    select: { id: true },
  });

  if (!customerRole) {
    throw { status: 500, message: "Customer role is missing", code: "ROLE_NOT_FOUND" };
  }

  return prisma.user.create({
    data: {
      fullName: String(fullName).trim(),
      email: String(email).trim().toLowerCase(),
      password,
      status,
      roleId: customerRole.id,
      profiles: {
        create: [{
          phone: phone ? String(phone).trim() : null,
          address: address ? String(address).trim() : null,
          isDefault: true,
        }],
      },
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      profiles: {
        select: {
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
        take: 1,
      },
    },
  });
}

async function updateCustomer(id, payload = {}) {
  const current = await getCustomerById(id);
  if (!current) return null;

  return prisma.$transaction(async (tx) => {
    const data = {};
    if (payload.fullName !== undefined) data.fullName = String(payload.fullName).trim();
    if (payload.email !== undefined) data.email = String(payload.email).trim().toLowerCase();
    if (payload.status !== undefined) data.status = payload.status;

    if (Object.keys(data).length) {
      await tx.user.update({
        where: { id: Number(id) },
        data,
      });
    }

    const currentProfile = current.profiles?.[0];
    const profileData = {};
    if (payload.phone !== undefined) profileData.phone = payload.phone ? String(payload.phone).trim() : null;
    if (payload.address !== undefined) profileData.address = payload.address ? String(payload.address).trim() : null;

    if (Object.keys(profileData).length) {
      if (currentProfile?.id) {
        await tx.profile.update({
          where: { id: currentProfile.id },
          data: profileData,
        });
      } else {
        await tx.profile.create({
          data: {
            userId: Number(id),
            ...profileData,
            isDefault: true,
          },
        });
      }
    }

    return tx.user.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        fullName: true,
        email: true,
        status: true,
        createdAt: true,
        profiles: {
          select: {
            phone: true,
            address: true,
            isDefault: true,
          },
          orderBy: { isDefault: "desc" },
          take: 1,
        },
      },
    });
  });
}

export {
  createCustomer,
  getCustomerById,
  listCustomers,
  updateCustomer,
};
