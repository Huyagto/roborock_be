import prisma from "@/config/prisma.js";

const productInclude = {
  category: true,
  images: { orderBy: { sortOrder: "asc" } },
  variants: { orderBy: { sortOrder: "asc" } },
};

function buildWhere({ search, categoryId, categorySlug, status, includeDeleted = false } = {}) {
  const where = {};

  if (!includeDeleted) {
    where.deletedAt = null;
  }

  if (status) {
    where.status = status;
  }

  if (categoryId) {
    where.categoryId = Number(categoryId);
  }

  if (categorySlug) {
    where.category = { slug: categorySlug };
  }

  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { slug: { contains: search, mode: "insensitive" } },
      { sku: { contains: search, mode: "insensitive" } },
      { brand: { contains: search, mode: "insensitive" } },
    ];
  }

  return where;
}

async function findAll({ skip = 0, take = 12, sortBy = "createdAt", sortOrder = "desc", ...filters } = {}) {
  const where = buildWhere(filters);
  const orderBy = { [sortBy]: sortOrder };

  const [items, total] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take,
      include: productInclude,
      orderBy,
    }),
    prisma.product.count({ where }),
  ]);

  return { items, total };
}

async function findFeatured(limit = 8) {
  return prisma.product.findMany({
    where: {
      deletedAt: null,
      status: "ACTIVE",
      isFeatured: true,
    },
    take: Number(limit),
    include: productInclude,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  });
}

async function findById(id, { includeDeleted = false } = {}) {
  return prisma.product.findFirst({
    where: {
      id: Number(id),
      ...(includeDeleted ? {} : { deletedAt: null }),
    },
    include: productInclude,
  });
}

async function findBySlug(slug) {
  return prisma.product.findFirst({
    where: {
      slug,
      deletedAt: null,
    },
    include: productInclude,
  });
}

async function findBySku(sku) {
  return prisma.product.findUnique({ where: { sku } });
}

async function findSlugOwner(slug) {
  return prisma.product.findUnique({ where: { slug } });
}

async function findCategoryById(id) {
  return prisma.category.findUnique({ where: { id: Number(id) } });
}

async function create(data) {
  return prisma.product.create({
    data,
    include: productInclude,
  });
}

async function update(id, data) {
  return prisma.product.update({
    where: { id: Number(id) },
    data,
    include: productInclude,
  });
}

async function softDelete(id) {
  return prisma.product.update({
    where: { id: Number(id) },
    data: {
      deletedAt: new Date(),
      status: "INACTIVE",
    },
    include: productInclude,
  });
}

async function createImages(productId, images) {
  if (!images.length) return [];

  await prisma.productImage.createMany({
    data: images.map((image, index) => ({
      productId: Number(productId),
      imageUrl: image.imageUrl,
      alt: image.alt ?? null,
      role: image.role ?? "GALLERY",
      width: image.width ?? null,
      height: image.height ?? null,
      mimeType: image.mimeType ?? null,
      sizeBytes: image.sizeBytes ?? null,
      sortOrder: image.sortOrder ?? index,
    })),
  });

  return prisma.productImage.findMany({
    where: { productId: Number(productId) },
    orderBy: { sortOrder: "asc" },
  });
}

async function findImage(productId, imageId) {
  return prisma.productImage.findFirst({
    where: {
      id: Number(imageId),
      productId: Number(productId),
    },
  });
}

async function deleteImage(productId, imageId) {
  return prisma.productImage.deleteMany({
    where: {
      id: Number(imageId),
      productId: Number(productId),
    },
  });
}

async function reorderImages(productId, items) {
  await prisma.$transaction(
    items.map((item) =>
      prisma.productImage.updateMany({
        where: {
          id: Number(item.id),
          productId: Number(productId),
        },
        data: { sortOrder: Number(item.sortOrder) },
      }),
    ),
  );

  return prisma.productImage.findMany({
    where: { productId: Number(productId) },
    orderBy: { sortOrder: "asc" },
  });
}

async function createVariant(productId, data) {
  return prisma.productVariant.create({
    data: {
      ...data,
      productId: Number(productId),
    },
  });
}

async function updateVariant(productId, variantId, data) {
  const result = await prisma.productVariant.updateMany({
    where: {
      id: Number(variantId),
      productId: Number(productId),
    },
    data,
  });

  if (!result.count) return null;
  return prisma.productVariant.findFirst({
    where: {
      id: Number(variantId),
      productId: Number(productId),
    },
  });
}

async function deleteVariant(productId, variantId) {
  return prisma.productVariant.deleteMany({
    where: {
      id: Number(variantId),
      productId: Number(productId),
    },
  });
}

export {
  productInclude,
  findAll,
  findFeatured,
  findById,
  findBySlug,
  findBySku,
  findSlugOwner,
  findCategoryById,
  create,
  update,
  softDelete,
  createImages,
  findImage,
  deleteImage,
  reorderImages,
  createVariant,
  updateVariant,
  deleteVariant,
};
