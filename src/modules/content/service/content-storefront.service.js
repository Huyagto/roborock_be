import * as repository from "@/modules/content/repository/content-storefront.repository.js";
import { remember } from "@/shared/cache/memory-cache.js";

const PUBLIC_CONTENT_CACHE_TTL_MS = 60_000;
const PUBLIC_CONTENT_STALE_TTL_MS = 5 * 60_000;

async function listBanners(query) {
  return remember(
    `client:banners:${query.page || ""}`,
    () => repository.findActiveBanners({ pageKey: query.page }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
    PUBLIC_CONTENT_STALE_TTL_MS,
  );
}

async function listVideos(query) {
  return remember(
    `client:videos:${JSON.stringify(query || {})}`,
    () => repository.findActiveVideos(query),
    PUBLIC_CONTENT_CACHE_TTL_MS,
    PUBLIC_CONTENT_STALE_TTL_MS,
  );
}

async function listPageSections(query) {
  const sections = await remember(
    `client:page-sections:${JSON.stringify(query || {})}`,
    () => repository.findActivePageSections(query),
    PUBLIC_CONTENT_CACHE_TTL_MS,
    PUBLIC_CONTENT_STALE_TTL_MS,
  );
  return sections.map(formatPageSection);
}

async function getPageSection(key) {
  const section = await remember(
    `client:page-section:${key}`,
    () => repository.findActivePageSectionByKey(key),
    PUBLIC_CONTENT_CACHE_TTL_MS,
    PUBLIC_CONTENT_STALE_TTL_MS,
  );
  if (!section) {
    throw {
      status: 404,
      code: "PAGE_SECTION_NOT_FOUND",
      message: "Page section not found",
    };
  }
  return formatPageSection(section);
}

function formatPageSection(section) {
  const mediaByRole = Object.fromEntries(
    section.media.map((item) => [item.role, item]),
  );
  return {
    id: section.id,
    key: `${section.page.key}.${section.sectionKey}`,
    pageKey: section.page.key,
    sectionKey: section.sectionKey,
    eyebrow: section.eyebrow,
    title: section.title,
    subtitle: section.subtitle,
    description: section.description,
    ctaLabel: section.ctaLabel,
    ctaHref: section.ctaHref,
    imageUrl: mediaByRole.image?.url || null,
    videoUrl: mediaByRole.video?.url || null,
    posterUrl: mediaByRole.video?.posterUrl || null,
    sortOrder: section.sortOrder,
    items: section.items.filter((item) => item.isActive),
    media: section.media,
  };
}

export {
  getPageSection,
  listBanners,
  listPageSections,
  listVideos,
};
