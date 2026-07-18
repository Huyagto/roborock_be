import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import { ALLOWED_SECTION_KEYS } from "@/modules/content-management/validation/content-management.validation.js";
import { uploadImage, uploadVideo } from "@/config/cloudinary.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { publishToRole } from "@/shared/realtime/event-bus.js";
import { pagination } from "@/shared/utils/pagination.js";
import prisma from "@/config/prisma.js";
import { notifyRole } from "@/modules/workbench/repository/workbench-shared.repository.js";
import { ROLES } from "@/shared/constants/roles.js";

const PRODUCT_FIELDS = [
  "name",
  "slug",
  "sku",
  "brand",
  "badge",
  "shortDescription",
  "description",
  "features",
  "specifications",
  "priceOnline",
  "pricePos",
  "categoryId",
  "warrantyMonths",
  "metaTitle",
  "metaDescription",
  "status",
  "displayStatus",
  "isFeatured",
  "sortOrder",
];

const CATEGORY_FIELDS = [
  "name",
  "slug",
  "description",
  "imageUrl",
  "heroImageUrl",
  "heroAlt",
  "sortOrder",
  "status",
  "parentId",
];

const BANNER_FIELDS = [
  "pageKey",
  "title",
  "subtitle",
  "ctaText",
  "ctaLink",
  "alt",
  "sortOrder",
  "status",
  "startAt",
  "endAt",
];

const VIDEO_FIELDS = [
  "pageKey",
  "sectionKey",
  "title",
  "description",
  "videoUrl",
  "posterUrl",
  "autoplay",
  "muted",
  "loop",
  "sortOrder",
  "status",
];

function pick(input, fields) {
  return fields.reduce((data, field) => {
    if (input[field] !== undefined) data[field] = input[field];
    return data;
  }, {});
}

function skuFromSlug(slug) {
  return String(slug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}

async function recordContentAudit(actor, action, description, oldValue, newValue) {
  await recordAudit({
    userId: actor?.userId,
    module: "content-management",
    action,
    description,
    oldValue,
    newValue,
    ipAddress: actor?.ipAddress,
  });
}

function publishContentEvent(type, data, actor, scope = {}) {
  publishToRole("PRODUCT_MANAGER", type, data, actor, scope);
  publishToRole("SYSTEM_ADMIN", type, data, actor, scope);
}

async function createProductForActiveBranches(data) {
  return prisma.$transaction(async (tx) => {
    const product = await repo.createProduct(data, tx);
    const warehouses = await tx.warehouse.findMany({
      where: { branch: { status: "ACTIVE" } },
      select: { id: true, branchId: true, branch: { select: { name: true } } },
    });

    if (warehouses.length) {
      await tx.inventory.createMany({
        data: warehouses.map((warehouse) => ({
          warehouseId: warehouse.id,
          productId: product.id,
          availableQuantity: 0,
        })),
        skipDuplicates: true,
      });
    }

    const branches = [...new Map(
      warehouses.map((warehouse) => [warehouse.branchId, warehouse.branch]),
    ).entries()];

    for (const [branchId, branch] of branches) {
      const notification = {
        branchId,
        entityType: "PRODUCT",
        entityId: product.id,
        title: "Sản phẩm mới cần lập kế hoạch nhập",
        message: `${product.name} (${product.sku}) đã được thêm vào danh mục của ${branch.name}`,
        metadata: { productId: product.id, productSku: product.sku, branchId },
      };

      await notifyRole(tx, {
        ...notification,
        roleName: ROLES.WAREHOUSE_STAFF,
        actionUrl: "/staff/warehouse-staff?section=transferCreate",
      });
      await notifyRole(tx, {
        ...notification,
        roleName: ROLES.STORE_SUPERVISOR,
        actionUrl: "/admin/supervisor?section=inventory",
      });
    }

    return product;
  });
}

async function assertCategory(categoryId) {
  if (!categoryId) return;
  const category = await repo.findCategoryById(categoryId);
  if (!category) throw { status: 404, code: "CATEGORY_NOT_FOUND", message: "Category not found" };
}

async function assertUniqueCategorySlug(slug, currentId = null) {
  if (!slug) return;
  const owner = await repo.findCategorySlugOwner(slug);
  if (owner && owner.id !== Number(currentId)) {
    throw { status: 409, code: "CATEGORY_SLUG_EXISTS", message: "Category slug already exists" };
  }
}

async function assertValidCategoryParent(parentId, currentId = null) {
  if (!parentId) return;
  if (Number(parentId) === Number(currentId)) {
    throw { status: 400, code: "INVALID_CATEGORY_PARENT", message: "Category cannot be its own parent" };
  }
  await assertCategory(parentId);
}

async function assertUniqueProduct({ slug, sku }, currentId = null) {
  if (slug) {
    const owner = await repo.findProductSlugOwner(slug);
    if (owner && owner.id !== Number(currentId)) {
      throw { status: 409, code: "PRODUCT_SLUG_EXISTS", message: "Product slug already exists" };
    }
  }

  if (sku) {
    const owner = await repo.findProductSkuOwner(sku);
    if (owner && owner.id !== Number(currentId)) {
      throw { status: 409, code: "PRODUCT_SKU_EXISTS", message: "Product SKU already exists" };
    }
  }
}

async function assertUniqueVariantSku(sku, currentId = null) {
  if (!sku) return;
  const owner = await repo.findProductVariantSkuOwner(sku);
  if (owner && owner.id !== Number(currentId)) {
    throw { status: 409, code: "PRODUCT_VARIANT_SKU_EXISTS", message: "Product variant SKU already exists" };
  }
}

async function listProducts(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findProducts({
    ...query,
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items, pagination: pagination(page, limit, total) };
}

async function listCategories(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findCategories({
    ...query,
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items, pagination: pagination(page, limit, total) };
}

async function getCategory(id) {
  const category = await repo.findCategoryById(id);
  if (!category) throw { status: 404, code: "CATEGORY_NOT_FOUND", message: "Category not found" };
  return category;
}

async function getCategoryBySlug(slug) {
  const category = await repo.findCategoryBySlug(slug);
  if (!category) throw { status: 404, code: "CATEGORY_NOT_FOUND", message: "Category not found" };
  return category;
}

async function applyCategoryFiles(data, files = {}) {
  if (files.image?.[0]) {
    data.imageUrl = await uploadImage(files.image[0].buffer, "roborock/categories");
  }
  if (files.heroImage?.[0]) {
    data.heroImageUrl = await uploadImage(files.heroImage[0].buffer, "roborock/categories/hero");
  }
  return data;
}

async function createCategory(input, files, actor) {
  await assertUniqueCategorySlug(input.slug);
  await assertValidCategoryParent(input.parentId);
  const data = await applyCategoryFiles(pick(input, CATEGORY_FIELDS), files);
  const category = await repo.createCategory(data);
  await recordContentAudit(actor, "category.create", `Created category ${category.name}`, null, category);
  publishContentEvent("category.updated", { categoryId: category.id, categorySlug: category.slug, action: "create" }, actor);
  return category;
}

async function updateCategory(id, input, files, actor) {
  const currentCategory = await getCategory(id);
  await assertUniqueCategorySlug(input.slug, id);
  await assertValidCategoryParent(input.parentId, id);
  const data = await applyCategoryFiles(pick(input, CATEGORY_FIELDS), files);
  const category = await repo.updateCategory(id, data);
  await recordContentAudit(actor, "category.update", `Updated category ${category.name}`, currentCategory, category);
  publishContentEvent("category.updated", { categoryId: category.id, categorySlug: category.slug, action: "update" }, actor);
  return category;
}

async function deleteCategory(id, actor) {
  const currentCategory = await getCategory(id);
  const category = await repo.archiveCategory(id);
  await recordContentAudit(actor, "category.archive", `Archived category ${currentCategory.name}`, currentCategory, category);
  publishContentEvent("category.updated", { categoryId: category.id, categorySlug: category.slug, action: "archive" }, actor);
  return category;
}

async function getProduct(id) {
  const product = await repo.findProductById(id);
  if (!product) throw { status: 404, code: "PRODUCT_NOT_FOUND", message: "Product not found" };
  return product;
}

async function createProduct(input, actor) {
  await assertCategory(input.categoryId);
  const data = pick(input, PRODUCT_FIELDS);
  data.sku = data.sku || skuFromSlug(data.slug);
  data.pricePos = data.pricePos ?? data.priceOnline;
  data.status = "ACTIVE";

  await assertUniqueProduct(data);
  const product = await createProductForActiveBranches(data);
  await recordContentAudit(actor, "product.create", `Created product ${product.name}`, null, product);
  publishContentEvent("product.updated", { productId: product.id, productSlug: product.slug, action: "create" }, actor);
  publishToRole(ROLES.WAREHOUSE_STAFF, "product.created", { productId: product.id, productSlug: product.slug }, actor);
  publishToRole(ROLES.STORE_SUPERVISOR, "product.created", { productId: product.id, productSlug: product.slug }, actor);
  return product;
}

async function updateProduct(id, input, actor) {
  const currentProduct = await getProduct(id);
  await assertCategory(input.categoryId);
  const data = pick(input, PRODUCT_FIELDS);
  await assertUniqueProduct(data, id);
  const product = await repo.updateProduct(id, data);
  await recordContentAudit(actor, "product.update", `Updated product ${product.name}`, currentProduct, product);
  publishContentEvent("product.updated", { productId: product.id, productSlug: product.slug, action: "update" }, actor);
  return product;
}

async function deleteProduct(id, actor) {
  const currentProduct = await getProduct(id);
  const product = await repo.softDeleteProduct(id);
  await recordContentAudit(actor, "product.delete", `Soft deleted product ${currentProduct.name}`, currentProduct, product);
  publishContentEvent("product.updated", { productId: product.id, productSlug: product.slug, action: "delete" }, actor);
  return product;
}

async function restoreProduct(id, actor) {
  const currentProduct = await repo.findProductByIdIncludingDeleted(id);
  if (!currentProduct) throw { status: 404, code: "PRODUCT_NOT_FOUND", message: "Product not found" };
  const product = await repo.restoreProduct(id);
  await recordContentAudit(actor, "product.restore", `Restored product ${currentProduct.name}`, currentProduct, product);
  publishContentEvent("product.updated", { productId: product.id, productSlug: product.slug, action: "restore" }, actor);
  return product;
}

async function listProductImages(productId) {
  await getProduct(productId);
  return repo.listProductImages(productId);
}

async function createProductImage(productId, input, file, actor) {
  await getProduct(productId);
  if (!file) {
    throw { status: 400, code: "IMAGE_REQUIRED", message: "Product image file is required" };
  }

  const imageUrl = await uploadImage(file.buffer, "roborock/products");
  const image = await repo.createProductImage(productId, {
    imageUrl,
    alt: input.alt ?? file.originalname,
    isPrimary: Boolean(input.isPrimary),
    sortOrder: input.sortOrder ?? 0,
    mimeType: file.mimetype,
    sizeBytes: file.size,
  });
  await recordContentAudit(actor, "product-image.create", `Added image to product ${productId}`, null, image);
  publishContentEvent("product.updated", { productId: Number(productId), imageId: image.id, action: "image.create" }, actor);
  return image;
}

async function updateProductImage(imageId, input, actor) {
  const currentImage = await repo.findProductImageById(imageId);
  const image = await repo.updateProductImage(imageId, input);
  if (!image) {
    throw { status: 404, code: "PRODUCT_IMAGE_NOT_FOUND", message: "Product image not found" };
  }
  await recordContentAudit(actor, "product-image.update", `Updated product image ${image.id}`, currentImage, image);
  publishContentEvent("product.updated", { productId: image.productId, imageId: image.id, action: "image.update" }, actor);
  return image;
}

async function deleteProductImage(imageId, actor) {
  const image = await repo.findProductImageById(imageId);
  if (!image) {
    throw { status: 404, code: "PRODUCT_IMAGE_NOT_FOUND", message: "Product image not found" };
  }
  const deletedImage = await repo.softDeleteProductImage(imageId);
  await recordContentAudit(actor, "product-image.delete", `Deleted product image ${image.id}`, image, deletedImage);
  publishContentEvent("product.updated", { productId: image.productId, imageId: image.id, action: "image.delete" }, actor);
  return deletedImage;
}

async function setPrimaryProductImage(imageId, actor) {
  const currentImage = await repo.findProductImageById(imageId);
  const image = await repo.setPrimaryProductImage(imageId);
  if (!image) {
    throw { status: 404, code: "PRODUCT_IMAGE_NOT_FOUND", message: "Product image not found" };
  }
  await recordContentAudit(actor, "product-image.primary", `Set primary image ${image.id}`, currentImage, image);
  publishContentEvent("product.updated", { productId: image.productId, imageId: image.id, action: "image.primary" }, actor);
  return image;
}

async function listProductVariants(productId) {
  await getProduct(productId);
  return repo.listProductVariants(productId);
}

async function createProductVariant(productId, input, actor, file) {
  await getProduct(productId);
  await assertUniqueVariantSku(input.sku);
  const data = { ...input };
  if (file) data.thumbnail = await uploadImage(file.buffer, "roborock/product-variants");
  const variant = await repo.createProductVariant(productId, data);
  await recordContentAudit(actor, "product-variant.create", `Created variant for product ${productId}`, null, variant);
  publishContentEvent("product.updated", { productId: Number(productId), variantId: variant.id, action: "variant.create" }, actor);
  return variant;
}

async function updateProductVariant(variantId, input, actor, file) {
  const currentVariant = await repo.findProductVariantById(variantId);
  if (!currentVariant) {
    throw { status: 404, code: "PRODUCT_VARIANT_NOT_FOUND", message: "Product variant not found" };
  }
  await assertUniqueVariantSku(input.sku, variantId);
  const data = { ...input };
  if (file) data.thumbnail = await uploadImage(file.buffer, "roborock/product-variants");
  const variant = await repo.updateProductVariant(variantId, data);
  await recordContentAudit(actor, "product-variant.update", `Updated variant ${variant.id}`, currentVariant, variant);
  publishContentEvent("product.updated", { productId: variant.productId, variantId: variant.id, action: "variant.update" }, actor);
  return variant;
}

async function deleteProductVariant(variantId, actor) {
  const currentVariant = await repo.findProductVariantById(variantId);
  if (!currentVariant) {
    throw { status: 404, code: "PRODUCT_VARIANT_NOT_FOUND", message: "Product variant not found" };
  }
  const variant = await repo.deleteProductVariant(variantId);
  await recordContentAudit(actor, "product-variant.delete", `Deleted variant ${variant.id}`, currentVariant, variant);
  publishContentEvent("product.updated", { productId: variant.productId, variantId: variant.id, action: "variant.delete" }, actor);
  return variant;
}

async function listBanners(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findBanners({
    search: query.search,
    status: query.status,
    pageKey: query.pageKey,
    skip: (page - 1) * limit,
    take: limit,
  });
  return { items, pagination: pagination(page, limit, total) };
}

async function getBanner(id) {
  const banner = await repo.findBannerById(id);
  if (!banner) throw { status: 404, code: "BANNER_NOT_FOUND", message: "Banner not found" };
  return banner;
}

async function applyBannerFiles(data, files = {}) {
  if (files.desktopImage?.[0]) {
    data.desktopImageUrl = await uploadImage(files.desktopImage[0].buffer, "roborock/client-banners");
  }
  if (files.mobileImage?.[0]) {
    data.mobileImageUrl = await uploadImage(files.mobileImage[0].buffer, "roborock/client-banners");
  }
  return data;
}

async function createBanner(input, files, actor) {
  const data = await applyBannerFiles(pick(input, BANNER_FIELDS), files);
  const banner = await repo.createBanner(data);
  await recordContentAudit(actor, "banner.create", `Created banner ${banner.title || banner.id}`, null, banner);
  publishContentEvent("content.banner.updated", { bannerId: banner.id, pageKey: banner.pageKey, action: "create" }, actor);
  return banner;
}

async function updateBanner(id, input, files, actor) {
  const currentBanner = await getBanner(id);
  const data = await applyBannerFiles(pick(input, BANNER_FIELDS), files);
  const banner = await repo.updateBanner(id, data);
  await recordContentAudit(actor, "banner.update", `Updated banner ${banner.title || banner.id}`, currentBanner, banner);
  publishContentEvent("content.banner.updated", { bannerId: banner.id, pageKey: banner.pageKey, action: "update" }, actor);
  return banner;
}

async function deleteBanner(id, actor) {
  const currentBanner = await getBanner(id);
  const banner = await repo.softDeleteBanner(id);
  await recordContentAudit(actor, "banner.delete", `Deleted banner ${currentBanner.title || currentBanner.id}`, currentBanner, banner);
  publishContentEvent("content.banner.updated", { bannerId: banner.id, pageKey: banner.pageKey, action: "delete" }, actor);
  return banner;
}

async function listVideos(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findVideos({
    search: query.search,
    status: query.status,
    pageKey: query.pageKey,
    sectionKey: query.sectionKey,
    skip: (page - 1) * limit,
    take: limit,
  });
  return { items, pagination: pagination(page, limit, total) };
}

async function getVideo(id) {
  const video = await repo.findVideoById(id);
  if (!video) throw { status: 404, code: "VIDEO_NOT_FOUND", message: "Video not found" };
  return video;
}

async function applyVideoFiles(data, files = {}) {
  if (files.video?.[0]) {
    data.videoUrl = await uploadVideo(files.video[0].buffer, "roborock/client-videos");
  }
  if (files.poster?.[0]) {
    data.posterUrl = await uploadImage(files.poster[0].buffer, "roborock/client-videos/posters");
  }
  return data;
}

async function createVideo(input, files, actor) {
  const data = await applyVideoFiles(pick(input, VIDEO_FIELDS), files);
  if (!data.videoUrl) {
    throw { status: 400, code: "VIDEO_REQUIRED", message: "Video file or external videoUrl is required" };
  }
  const video = await repo.createVideo(data);
  await recordContentAudit(actor, "video.create", `Created video ${video.title || video.id}`, null, video);
  publishContentEvent("content.video.updated", { videoId: video.id, pageKey: video.pageKey, sectionKey: video.sectionKey, action: "create" }, actor);
  return video;
}

async function updateVideo(id, input, files, actor) {
  const currentVideo = await getVideo(id);
  const data = await applyVideoFiles(pick(input, VIDEO_FIELDS), files);
  const video = await repo.updateVideo(id, data);
  await recordContentAudit(actor, "video.update", `Updated video ${video.title || video.id}`, currentVideo, video);
  publishContentEvent("content.video.updated", { videoId: video.id, pageKey: video.pageKey, sectionKey: video.sectionKey, action: "update" }, actor);
  return video;
}

async function deleteVideo(id, actor) {
  const currentVideo = await getVideo(id);
  const video = await repo.softDeleteVideo(id);
  await recordContentAudit(actor, "video.delete", `Deleted video ${currentVideo.title || currentVideo.id}`, currentVideo, video);
  publishContentEvent("content.video.updated", { videoId: video.id, pageKey: video.pageKey, sectionKey: video.sectionKey, action: "delete" }, actor);
  return video;
}

async function listPageSections(query) {
  const sections = await repo.findPageSections(query);
  return sections.map(formatPageSection);
}

async function getPageSection(key) {
  assertAllowedSectionKey(key);
  const section = await repo.findPageSectionByKey(key);
  if (!section) {
    throw { status: 404, code: "PAGE_SECTION_NOT_FOUND", message: "Page section not found" };
  }
  return formatPageSection(section);
}

async function updatePageSection(key, input, actor) {
  assertAllowedSectionKey(key);
  const currentSection = await repo.findPageSectionByKey(key);
  const section = await repo.upsertPageSection(key, input);
  await recordContentAudit(actor, "page-section.update", `Updated page section ${key}`, currentSection ? formatPageSection(currentSection) : null, formatPageSection(section));
  publishContentEvent("content.section.updated", { sectionKey: key, pageKey: section.page.key, action: "update" }, actor);
  return formatPageSection(section);
}

function assertAllowedSectionKey(key) {
  if (!ALLOWED_SECTION_KEYS.includes(key)) {
    throw {
      status: 400,
      code: "SECTION_KEY_NOT_ALLOWED",
      message: "Page section key is not allowed",
      details: { allowedSectionKeys: ALLOWED_SECTION_KEYS },
    };
  }
}

function formatPageSection(section) {
  const mediaByRole = Object.fromEntries(section.media.map((item) => [item.role, item]));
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
    status: section.isActive ? "ACTIVE" : "INACTIVE",
    items: section.items,
    media: section.media,
  };
}

export {
  listCategories,
  getCategory,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory,
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  restoreProduct,
  listProductImages,
  createProductImage,
  updateProductImage,
  deleteProductImage,
  setPrimaryProductImage,
  listProductVariants,
  createProductVariant,
  updateProductVariant,
  deleteProductVariant,
  listBanners,
  getBanner,
  createBanner,
  updateBanner,
  deleteBanner,
  listVideos,
  getVideo,
  createVideo,
  updateVideo,
  deleteVideo,
  listPageSections,
  getPageSection,
  updatePageSection,
};
