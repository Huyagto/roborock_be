import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import prisma from "@/config/prisma.js";

function pagination(page, limit, total) {
  return {
    total,
    page: Number(page),
    limit: Number(limit),
    totalPages: Math.ceil(total / limit),
  };
}

async function listProducts(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findProducts({
    ...query,
    includeInactive: false,
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items, pagination: pagination(page, limit, total) };
}

async function listCategories(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 50);
  const { items, total } = await repo.findCategories({
    ...query,
    status: "PUBLISHED",
    skip: (page - 1) * limit,
    take: limit,
    sortBy: "sortOrder",
    sortOrder: "asc",
  });

  return { items, pagination: pagination(page, limit, total) };
}

async function listBranches() {
  const branches = await prisma.branch.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      address: true,
      city: true,
      district: true,
      phone: true,
      email: true,
      openingHours: true,
      mapEmbedUrl: true,
      imageUrl: true,
      heroImageUrl: true,
      latitude: true,
      longitude: true,
      storeType: true,
      status: true,
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return branches.map((branch) => ({
    ...branch,
    latitude: branch.latitude == null ? null : Number(branch.latitude),
    longitude: branch.longitude == null ? null : Number(branch.longitude),
  }));
}

async function getCategoryBySlug(slug) {
  const category = await repo.findCategoryBySlug(slug, true);
  if (!category) throw { status: 404, code: "CATEGORY_NOT_FOUND", message: "Category not found" };
  return category;
}

async function getProductBySlug(slug) {
  const product = await repo.findProductBySlug(slug);
  if (!product) throw { status: 404, code: "PRODUCT_NOT_FOUND", message: "Product not found" };
  return product;
}

async function listBanners(query) {
  return repo.findActiveBanners({ pageKey: query.page });
}

async function listVideos(query) {
  return repo.findActiveVideos(query);
}

async function listPageSections(query) {
  const sections = await repo.findPageSections({ ...query, status: "ACTIVE" });
  return sections.map(formatPageSection);
}

async function getPageSection(key) {
  const section = await repo.findPageSectionByKey(key, true);
  if (!section) throw { status: 404, code: "PAGE_SECTION_NOT_FOUND", message: "Page section not found" };
  return formatPageSection(section);
}

function formatPageSection(section) {
  const mediaByRole = Object.fromEntries(section.media.map((item) => [item.role, item]));
  return {
    id: section.id,
    key: `${section.page.key}.${section.sectionKey}`,
    pageKey: section.page.key,
    sectionKey: section.sectionKey,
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
  listCategories,
  listBranches,
  getCategoryBySlug,
  listProducts,
  getProductBySlug,
  listBanners,
  listVideos,
  listPageSections,
  getPageSection,
};
