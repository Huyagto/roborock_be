import * as repo from "@/modules/content-management/repository/content-management.repository.js";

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

export {
  assertCategory,
  assertUniqueCategorySlug,
  assertUniqueProduct,
  assertUniqueVariantSku,
  assertValidCategoryParent,
};

