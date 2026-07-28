import prisma from "@/config/prisma.js";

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
  findPageSectionByKey,
  findPageSections,
  upsertPageSection,
};

