import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import { remember } from "@/shared/cache/memory-cache.js";
import { pagination } from "@/modules/client/service/client-service.helpers.js";

const PUBLIC_CONTENT_CACHE_TTL_MS = 60_000;

async function listProducts(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const cacheKey = `client:products:${JSON.stringify({
    ...query,
    page,
    limit,
  })}`;
  const { items, total } = await remember(
    cacheKey,
    () =>
      repo.findProducts({
        ...query,
        view: query.view || "catalog",
        includeInactive: false,
        skip: (page - 1) * limit,
        take: limit,
      }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );

  return { items, pagination: pagination(page, limit, total) };
}

async function listCategories(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 50);
  const cacheKey = `client:categories:${JSON.stringify({
    ...query,
    page,
    limit,
  })}`;
  const { items, total } = await remember(
    cacheKey,
    () =>
      repo.findCategories({
        ...query,
        status: "PUBLISHED",
        skip: (page - 1) * limit,
        take: limit,
        sortBy: "sortOrder",
        sortOrder: "asc",
      }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );

  return { items, pagination: pagination(page, limit, total) };
}

async function getCategoryBySlug(slug) {
  const category = await remember(
    `client:category:${slug}`,
    () => repo.findCategoryBySlug(slug, true),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
  if (!category)
    throw {
      status: 404,
      code: "CATEGORY_NOT_FOUND",
      message: "Category not found",
    };
  return category;
}

async function getProductBySlug(slug) {
  const product = await remember(
    `client:product:${slug}`,
    () => repo.findProductBySlug(slug),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
  if (!product)
    throw {
      status: 404,
      code: "PRODUCT_NOT_FOUND",
      message: "Product not found",
    };
  return product;
}

async function listBanners(query) {
  return remember(
    `client:banners:${query.page || ""}`,
    () => repo.findActiveBanners({ pageKey: query.page }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
}

async function listVideos(query) {
  return remember(
    `client:videos:${JSON.stringify(query || {})}`,
    () => repo.findActiveVideos(query),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
}

async function listPageSections(query) {
  const sections = await remember(
    `client:page-sections:${JSON.stringify(query || {})}`,
    () => repo.findPageSections({ ...query, status: "ACTIVE" }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
  return sections.map(formatPageSection);
}

async function getPageSection(key) {
  const section = await remember(
    `client:page-section:${key}`,
    () => repo.findPageSectionByKey(key, true),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
  if (!section)
    throw {
      status: 404,
      code: "PAGE_SECTION_NOT_FOUND",
      message: "Page section not found",
    };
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
  getCategoryBySlug,
  getPageSection,
  getProductBySlug,
  listBanners,
  listCategories,
  listPageSections,
  listProducts,
  listVideos,
};
