import prisma from "@/config/prisma.js";

export const categoriesRepository = {
  findMany({ includeProductCount = false } = {}) {
    return prisma.category.findMany({
      where: {
        status: "ACTIVE",
      },
      orderBy: {
        createdAt: "desc",
      },
      include: includeProductCount
        ? {
            _count: {
              select: {
                products: true,
              },
            },
          }
        : undefined,
    });
  },

  findBySlug(slug) {
    return prisma.category.findFirst({
      where: {
        slug,
        status: "ACTIVE",
      },
      include: {
        _count: {
          select: {
            products: true,
          },
        },
      },
    });
  },

  findById(id) {
    return prisma.category.findUnique({
      where: {
        id: Number(id),
      },
    });
  },

  create(data) {
    return prisma.category.create({
      data,
    });
  },

  update(id, data) {
    return prisma.category.update({
      where: {
        id: Number(id),
      },
      data,
    });
  },

  delete(id) {
    return prisma.category.update({
      where: {
        id: Number(id),
      },
      data: {
        status: "INACTIVE",
      },
    });
  },
};