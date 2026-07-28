import prisma from "@/config/prisma.js";

const pageSectionInclude = Object.freeze({
  page: true,
  media: { orderBy: { sortOrder: "asc" } },
  items: { orderBy: { sortOrder: "asc" } },
});

function asContentPageKey(value) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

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

async function findActiveBanners({ pageKey } = {}) {
  const contentPageKey = asContentPageKey(pageKey);
  return prisma.clientBanner.findMany({
    where: {
      deletedAt: null,
      status: "ACTIVE",
      ...(contentPageKey ? { pageKey: contentPageKey } : {}),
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

async function findActiveVideos({ pageKey, sectionKey } = {}) {
  const contentPageKey = asContentPageKey(pageKey);
  return prisma.clientVideo.findMany({
    where: {
      deletedAt: null,
      status: "ACTIVE",
      ...(contentPageKey ? { pageKey: contentPageKey } : {}),
      ...(sectionKey ? { sectionKey } : {}),
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  });
}

async function findActivePageSections({ page, pageKey } = {}) {
  const contentPageKey = page || pageKey;
  return prisma.pageSection.findMany({
    where: {
      ...(contentPageKey ? { page: { key: contentPageKey } } : {}),
      isActive: true,
    },
    include: pageSectionInclude,
    orderBy: [{ pageId: "asc" }, { sortOrder: "asc" }],
  });
}

async function findActivePageSectionByKey(key) {
  const { pageKey, sectionKey } = pageSectionKeyParts(key);
  return prisma.pageSection.findFirst({
    where: {
      sectionKey,
      page: { key: pageKey },
      isActive: true,
    },
    include: pageSectionInclude,
  });
}

export {
  findActiveBanners,
  findActivePageSectionByKey,
  findActivePageSections,
  findActiveVideos,
};
