import prisma from "@/config/prisma.js";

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

export {
  createBanner,
  createVideo,
  findActiveBanners,
  findActiveVideos,
  findBannerById,
  findBanners,
  findVideoById,
  findVideos,
  softDeleteBanner,
  softDeleteVideo,
  updateBanner,
  updateVideo,
};

