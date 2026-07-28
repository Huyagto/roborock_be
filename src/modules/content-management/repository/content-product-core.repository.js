import prisma from "@/config/prisma.js";

const productInclude = {
  category: true,
  images: {
    where: { deletedAt: null },
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
  },
  variants: {
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  },
};

const productCatalogSelect = {
  id: true,
  name: true,
  slug: true,
  sku: true,
  brand: true,
  badge: true,
  shortDescription: true,
  priceOnline: true,
  thumbnail: true,
  isFeatured: true,
  sortOrder: true,
  status: true,
  displayStatus: true,
  category: {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  },
  images: {
    where: { deletedAt: null },
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
    take: 2,
    select: {
      imageUrl: true,
      alt: true,
      role: true,
      isPrimary: true,
      sortOrder: true,
      width: true,
      height: true,
    },
  },
  variants: {
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    take: 4,
    select: {
      id: true,
      name: true,
      colorName: true,
      colorHex: true,
      thumbnail: true,
      sortOrder: true,
    },
  },
};

function productWhere({ search, categoryId, categorySlug, status, isFeatured, includeInactive = true, includeDeleted = false } = {}) {
  const where = includeDeleted ? {} : { deletedAt: null };

  if (!includeInactive) {
    where.displayStatus = { in: ["ACTIVE", "OUT_OF_STOCK"] };
    where.status = "ACTIVE";
  } else if (status) {
    where.displayStatus = status;
  }

  if (categoryId) where.categoryId = Number(categoryId);
  if (categorySlug) where.category = { slug: categorySlug };
  if (isFeatured !== undefined) where.isFeatured = Boolean(isFeatured);
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { sku: { contains: search, mode: "insensitive" } },
      { brand: { contains: search, mode: "insensitive" } },
      { slug: { contains: search, mode: "insensitive" } },
      { shortDescription: { contains: search, mode: "insensitive" } },
    ];
  }

  return where;
}

async function findProducts({
  skip = 0,
  take = 12,
  sortBy = "createdAt",
  sortOrder = "desc",
  view = "full",
  ...filters
} = {}) {
  const where = productWhere(filters);
  const [items, total] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take,
      orderBy: [{ [sortBy]: sortOrder }, { name: "asc" }, { id: "asc" }],
      ...(view === "catalog"
        ? { select: productCatalogSelect }
        : { include: productInclude }),
    }),
    prisma.product.count({ where }),
  ]);

  return { items, total };
}

async function findProductById(id, includeInactive = true) {
  return prisma.product.findFirst({
    where: {
      id: Number(id),
      deletedAt: null,
      ...(includeInactive ? {} : { status: "ACTIVE", displayStatus: { in: ["ACTIVE", "OUT_OF_STOCK"] } }),
    },
    include: productInclude,
  });
}

async function findProductBySlug(slug) {
  return prisma.product.findFirst({
    where: {
      slug,
      deletedAt: null,
      status: "ACTIVE",
      displayStatus: { in: ["ACTIVE", "OUT_OF_STOCK"] },
    },
    include: productInclude,
  });
}

async function findProductSlugOwner(slug) {
  return prisma.product.findUnique({ where: { slug } });
}

async function findProductSkuOwner(sku) {
  return prisma.product.findUnique({ where: { sku } });
}

async function findCategoryById(id) {
  return prisma.category.findUnique({ where: { id: Number(id) } });
}

async function createProduct(data, db = prisma) {
  return db.product.create({
    data,
    include: productInclude,
  });
}

async function updateProduct(id, data) {
  return prisma.product.update({
    where: { id: Number(id) },
    data,
    include: productInclude,
  });
}

async function softDeleteProduct(id) {
  return prisma.product.update({
    where: { id: Number(id) },
    data: {
      deletedAt: new Date(),
      displayStatus: "INACTIVE",
      status: "INACTIVE",
    },
    include: productInclude,
  });
}

async function restoreProduct(id) {
  return prisma.product.update({
    where: { id: Number(id) },
    data: {
      deletedAt: null,
      displayStatus: "ACTIVE",
      status: "ACTIVE",
    },
    include: productInclude,
  });
}

export {
  createProduct,
  findCategoryById,
  findProductById,
  findProductBySlug,
  findProductSkuOwner,
  findProductSlugOwner,
  findProducts,
  restoreProduct,
  softDeleteProduct,
  updateProduct,
};
