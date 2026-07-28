import prisma from "@/config/prisma.js";

function categoryWhere({ search, status, parentId, activeOnly = false } = {}) {
  const where = {};
  if (activeOnly) where.status = "PUBLISHED";
  else if (status) where.status = status;
  if (parentId !== undefined) where.parentId = parentId ? Number(parentId) : null;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { slug: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }
  return where;
}

async function findCategories({ skip = 0, take = 12, sortBy = "sortOrder", sortOrder = "asc", ...filters } = {}) {
  const where = categoryWhere(filters);
  const [items, total] = await Promise.all([
    prisma.category.findMany({
      where,
      skip,
      take,
      orderBy: [{ [sortBy]: sortOrder }, { createdAt: "desc" }],
      include: {
        parent: true,
        _count: { select: { products: true, children: true } },
      },
    }),
    prisma.category.count({ where }),
  ]);

  return { items, total };
}

async function findActiveCategories(filters = {}) {
  return prisma.category.findMany({
    where: categoryWhere({ ...filters, activeOnly: true }),
    include: {
      _count: { select: { products: true, children: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  });
}

async function findCategoryBySlug(slug, activeOnly = false) {
  return prisma.category.findFirst({
    where: {
      slug,
      ...(activeOnly ? { status: "PUBLISHED" } : {}),
    },
    include: {
      parent: true,
      children: { orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] },
      _count: { select: { products: true, children: true } },
    },
  });
}

async function findCategorySlugOwner(slug) {
  return prisma.category.findUnique({ where: { slug } });
}

async function createCategory(data) {
  return prisma.category.create({
    data,
    include: {
      parent: true,
      _count: { select: { products: true, children: true } },
    },
  });
}

async function updateCategory(id, data) {
  return prisma.category.update({
    where: { id: Number(id) },
    data,
    include: {
      parent: true,
      _count: { select: { products: true, children: true } },
    },
  });
}

async function archiveCategory(id) {
  return prisma.category.update({
    where: { id: Number(id) },
    data: { status: "ARCHIVED" },
    include: {
      parent: true,
      _count: { select: { products: true, children: true } },
    },
  });
}

export {
  archiveCategory,
  createCategory,
  findActiveCategories,
  findCategories,
  findCategoryBySlug,
  findCategorySlugOwner,
  updateCategory,
};
