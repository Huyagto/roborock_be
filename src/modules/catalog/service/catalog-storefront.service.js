import * as repo from "@/modules/catalog/repository/catalog-storefront.repository.js";
import { remember } from "@/shared/cache/memory-cache.js";
import { pagination } from "@/shared/utils/pagination.js";

const PUBLIC_CATALOG_CACHE_TTL_MS = 60_000;
const PUBLIC_CATALOG_STALE_TTL_MS = 5 * 60_000;

async function listProducts(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const cacheKey = `catalog:storefront:products:${JSON.stringify({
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
    PUBLIC_CATALOG_CACHE_TTL_MS,
    PUBLIC_CATALOG_STALE_TTL_MS,
  );

  return { items, pagination: pagination(page, limit, total) };
}

async function listCategories(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 50);
  const cacheKey = `catalog:storefront:categories:${JSON.stringify({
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
    PUBLIC_CATALOG_CACHE_TTL_MS,
    PUBLIC_CATALOG_STALE_TTL_MS,
  );

  return { items, pagination: pagination(page, limit, total) };
}

async function getCategoryBySlug(slug) {
  const category = await remember(
    `catalog:storefront:category:${slug}`,
    () => repo.findCategoryBySlug(slug, true),
    PUBLIC_CATALOG_CACHE_TTL_MS,
    PUBLIC_CATALOG_STALE_TTL_MS,
  );
  if (!category) {
    throw {
      status: 404,
      code: "CATEGORY_NOT_FOUND",
      message: "Category not found",
    };
  }
  return category;
}

async function getProductBySlug(slug) {
  const product = await remember(
    `catalog:storefront:product:${slug}`,
    () => repo.findProductBySlug(slug),
    PUBLIC_CATALOG_CACHE_TTL_MS,
    PUBLIC_CATALOG_STALE_TTL_MS,
  );
  if (!product) {
    throw {
      status: 404,
      code: "PRODUCT_NOT_FOUND",
      message: "Product not found",
    };
  }
  return product;
}

export {
  getCategoryBySlug,
  getProductBySlug,
  listCategories,
  listProducts,
};
