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

async function listProductImages(productId) {
  return prisma.productImage.findMany({
    where: { productId: Number(productId), deletedAt: null },
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
  });
}

async function createProductImage(productId, data) {
  return prisma.$transaction(async (tx) => {
    if (data.isPrimary) {
      await tx.productImage.updateMany({
        where: { productId: Number(productId), deletedAt: null },
        data: { isPrimary: false, role: "GALLERY" },
      });
    }

    const image = await tx.productImage.create({
      data: {
        ...data,
        role: data.isPrimary ? "THUMBNAIL" : "GALLERY",
        productId: Number(productId),
      },
    });
    if (data.isPrimary) {
      await tx.product.update({
        where: { id: Number(productId) },
        data: { thumbnail: image.imageUrl },
      });
    }
    return image;
  });
}

async function findProductByIdIncludingDeleted(id) {
  return prisma.product.findUnique({
    where: { id: Number(id) },
    include: productInclude,
  });
}

async function findProductImageById(imageId) {
  return prisma.productImage.findFirst({
    where: { id: Number(imageId), deletedAt: null },
  });
}

async function updateProductImage(imageId, data) {
  return prisma.$transaction(async (tx) => {
    const image = await tx.productImage.findFirst({
      where: { id: Number(imageId), deletedAt: null },
    });
    if (!image) return null;

    if (data.isPrimary) {
      await tx.productImage.updateMany({
        where: { productId: image.productId, deletedAt: null },
        data: { isPrimary: false, role: "GALLERY" },
      });
    }

    const updatedImage = await tx.productImage.update({
      where: { id: Number(imageId) },
      data: {
        ...data,
        ...(data.isPrimary !== undefined ? { role: data.isPrimary ? "THUMBNAIL" : "GALLERY" } : {}),
      },
    });
    if (data.isPrimary) {
      await tx.product.update({
        where: { id: image.productId },
        data: { thumbnail: updatedImage.imageUrl },
      });
    }
    return updatedImage;
  });
}

async function softDeleteProductImage(imageId) {
  return prisma.$transaction(async (tx) => {
    const image = await tx.productImage.findFirst({
      where: { id: Number(imageId), deletedAt: null },
    });
    if (!image) return null;
    const deletedImage = await tx.productImage.update({
      where: { id: Number(imageId) },
      data: {
        deletedAt: new Date(),
        isPrimary: false,
        role: "GALLERY",
      },
    });
    if (image.isPrimary) {
      const replacement = await tx.productImage.findFirst({
        where: { productId: image.productId, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      });
      if (replacement) {
        await tx.productImage.update({
          where: { id: replacement.id },
          data: { isPrimary: true, role: "THUMBNAIL" },
        });
      }
      await tx.product.update({
        where: { id: image.productId },
        data: { thumbnail: replacement?.imageUrl || null },
      });
    }
    return deletedImage;
  });
}

async function setPrimaryProductImage(imageId) {
  return prisma.$transaction(async (tx) => {
    const image = await tx.productImage.findFirst({
      where: { id: Number(imageId), deletedAt: null },
    });
    if (!image) return null;

    await tx.productImage.updateMany({
      where: { productId: image.productId, deletedAt: null },
      data: { isPrimary: false, role: "GALLERY" },
    });

    const primaryImage = await tx.productImage.update({
      where: { id: Number(imageId) },
      data: { isPrimary: true, role: "THUMBNAIL" },
    });
    await tx.product.update({
      where: { id: image.productId },
      data: { thumbnail: primaryImage.imageUrl },
    });
    return primaryImage;
  });
}

async function listProductVariants(productId) {
  return prisma.productVariant.findMany({
    where: { productId: Number(productId) },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
}

async function findProductVariantById(variantId) {
  return prisma.productVariant.findUnique({
    where: { id: Number(variantId) },
  });
}

async function findProductVariantSkuOwner(sku) {
  return prisma.productVariant.findFirst({
    where: { sku },
  });
}

async function createProductVariant(productId, data) {
  return prisma.productVariant.create({
    data: {
      ...data,
      productId: Number(productId),
    },
  });
}

async function updateProductVariant(variantId, data) {
  return prisma.productVariant.update({
    where: { id: Number(variantId) },
    data,
  });
}

async function deleteProductVariant(variantId) {
  return prisma.productVariant.delete({
    where: { id: Number(variantId) },
  });
}

function asContentPageKey(value) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function bannerWhere({ search, status, pageKey } = {}) {
  const where = { deletedAt: null };
  if (status) where.status = status;
  const contentPageKey = asContentPageKey(pageKey);
  if (contentPageKey) where.pageKey = contentPageKey;
  if (search) {
    where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { subtitle: { contains: search, mode: "insensitive" } },
    ];
  }
  return where;
}

function videoWhere({ search, status, pageKey, sectionKey } = {}) {
  const where = { deletedAt: null };
  if (status) where.status = status;
  const contentPageKey = asContentPageKey(pageKey);
  if (contentPageKey) where.pageKey = contentPageKey;
  if (sectionKey) where.sectionKey = sectionKey;
  if (search) {
    where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }
  return where;
}

async function findBanners({
  skip = 0,
  take = 12,
  search,
  status,
  pageKey,
} = {}) {
  const where = bannerWhere({ search, status, pageKey });
  const [items, total] = await Promise.all([
    prisma.clientBanner.findMany({
      where,
      skip,
      take,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    prisma.clientBanner.count({ where }),
  ]);
  return { items, total };
}

async function findActiveBanners({ pageKey } = {}) {
  return prisma.clientBanner.findMany({
    where: {
      ...bannerWhere({ pageKey, status: "ACTIVE" }),
      OR: [
        { startAt: null },
        { startAt: { lte: new Date() } },
      ],
      AND: [
        {
          OR: [
            { endAt: null },
            { endAt: { gte: new Date() } },
          ],
        },
      ],
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  });
}

async function findBannerById(id, activeOnly = false) {
  return prisma.clientBanner.findFirst({
    where: {
      id: Number(id),
      deletedAt: null,
      ...(activeOnly ? { status: "ACTIVE" } : {}),
    },
  });
}

async function createBanner(data) {
  return prisma.clientBanner.create({ data });
}

async function updateBanner(id, data) {
  return prisma.clientBanner.update({ where: { id: Number(id) }, data });
}

async function softDeleteBanner(id) {
  return prisma.clientBanner.update({
    where: { id: Number(id) },
    data: { deletedAt: new Date(), status: "INACTIVE" },
  });
}

async function findVideos({
  skip = 0,
  take = 12,
  search,
  status,
  pageKey,
  sectionKey,
} = {}) {
  const where = videoWhere({ search, status, pageKey, sectionKey });
  const [items, total] = await Promise.all([
    prisma.clientVideo.findMany({
      where,
      skip,
      take,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    prisma.clientVideo.count({ where }),
  ]);
  return { items, total };
}

async function findActiveVideos({ pageKey, sectionKey } = {}) {
  return prisma.clientVideo.findMany({
    where: videoWhere({ pageKey, sectionKey, status: "ACTIVE" }),
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  });
}

async function findVideoById(id, activeOnly = false) {
  return prisma.clientVideo.findFirst({
    where: {
      id: Number(id),
      deletedAt: null,
      ...(activeOnly ? { status: "ACTIVE" } : {}),
    },
  });
}

async function createVideo(data) {
  return prisma.clientVideo.create({ data });
}

async function updateVideo(id, data) {
  return prisma.clientVideo.update({ where: { id: Number(id) }, data });
}

async function softDeleteVideo(id) {
  return prisma.clientVideo.update({
    where: { id: Number(id) },
    data: { deletedAt: new Date(), status: "INACTIVE" },
  });
}

const pageSectionInclude = {
  page: true,
  media: { orderBy: { sortOrder: "asc" } },
  items: { orderBy: { sortOrder: "asc" } },
};

function pageSectionKeyParts(key) {
  const normalizedKey = String(key || "").trim();
  const separatorIndex = normalizedKey.indexOf(".");
  if (separatorIndex <= 0 || separatorIndex === normalizedKey.length - 1) {
    return { pageKey: normalizedKey, sectionKey: "" };
  }

  return {
    pageKey: normalizedKey.slice(0, separatorIndex),
    sectionKey: normalizedKey.slice(separatorIndex + 1),
  };
}

async function findPageSections({ page, pageKey, status } = {}) {
  const contentPageKey = page || pageKey;
  return prisma.pageSection.findMany({
    where: {
      ...(contentPageKey ? { page: { key: contentPageKey } } : {}),
      ...(status ? { isActive: status === "ACTIVE" } : {}),
    },
    include: pageSectionInclude,
    orderBy: [{ pageId: "asc" }, { sortOrder: "asc" }],
  });
}

async function findPageSectionByKey(key, activeOnly = false) {
  const { pageKey, sectionKey } = pageSectionKeyParts(key);
  return prisma.pageSection.findFirst({
    where: {
      sectionKey,
      page: { key: pageKey },
      ...(activeOnly ? { isActive: true } : {}),
    },
    include: pageSectionInclude,
  });
}

async function upsertPageSection(key, data) {
  const { pageKey, sectionKey } = pageSectionKeyParts(key);
  return prisma.$transaction(async (tx) => {
    const page = await tx.page.upsert({
      where: { key: pageKey },
      update: {},
      create: { key: pageKey, title: pageKey, status: "PUBLISHED" },
    });

    const section = await tx.pageSection.upsert({
      where: {
        uq_page_section_key: {
          pageId: page.id,
          sectionKey,
        },
      },
      update: {
        eyebrow: data.eyebrow,
        title: data.title,
        subtitle: data.subtitle,
        description: data.description,
        ctaLabel: data.ctaLabel,
        ctaHref: data.ctaHref,
        sortOrder: data.sortOrder,
        isActive: data.status ? data.status === "ACTIVE" : undefined,
      },
      create: {
        pageId: page.id,
        sectionKey,
        eyebrow: data.eyebrow,
        title: data.title,
        subtitle: data.subtitle,
        description: data.description,
        ctaLabel: data.ctaLabel,
        ctaHref: data.ctaHref,
        sortOrder: data.sortOrder ?? 0,
        isActive: data.status ? data.status === "ACTIVE" : true,
      },
    });

    await upsertSectionMedia(tx, section.id, "image", "IMAGE", data.imageUrl, null);
    await upsertSectionMedia(tx, section.id, "video", "VIDEO", data.videoUrl, data.posterUrl);

    return tx.pageSection.findUnique({
      where: { id: section.id },
      include: pageSectionInclude,
    });
  });
}

async function upsertSectionMedia(tx, sectionId, role, mediaType, url, posterUrl) {
  if (url === undefined && posterUrl === undefined) return;

  const existing = await tx.sectionMedia.findFirst({
    where: { sectionId, role },
  });

  if (url === null) {
    if (existing) await tx.sectionMedia.delete({ where: { id: existing.id } });
    return;
  }

  if (existing) {
    await tx.sectionMedia.update({
      where: { id: existing.id },
      data: {
        ...(url !== undefined ? { url } : {}),
        ...(posterUrl !== undefined ? { posterUrl } : {}),
      },
    });
    return;
  }

  if (url) {
    await tx.sectionMedia.create({
      data: {
        sectionId,
        role,
        mediaType,
        url,
        posterUrl,
      },
    });
  }
}

export {
  findCategories,
  findActiveCategories,
  findCategoryBySlug,
  findCategorySlugOwner,
  createCategory,
  updateCategory,
  archiveCategory,
  findProducts,
  findProductById,
  findProductByIdIncludingDeleted,
  findProductBySlug,
  findProductSlugOwner,
  findProductSkuOwner,
  findCategoryById,
  createProduct,
  updateProduct,
  softDeleteProduct,
  restoreProduct,
  listProductImages,
  createProductImage,
  findProductImageById,
  updateProductImage,
  softDeleteProductImage,
  setPrimaryProductImage,
  listProductVariants,
  findProductVariantById,
  findProductVariantSkuOwner,
  createProductVariant,
  updateProductVariant,
  deleteProductVariant,
  findBanners,
  findActiveBanners,
  findBannerById,
  createBanner,
  updateBanner,
  softDeleteBanner,
  findVideos,
  findActiveVideos,
  findVideoById,
  createVideo,
  updateVideo,
  softDeleteVideo,
  findPageSections,
  findPageSectionByKey,
  upsertPageSection,
};
