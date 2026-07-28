import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import { uploadImage } from "@/config/cloudinary.js";
import { pagination } from "@/shared/utils/pagination.js";

import {
  CATEGORY_FIELDS,
  pick,
  publishContentEvent,
  recordContentAudit,
} from "./content-management.shared.js";
import {
  assertUniqueCategorySlug,
  assertValidCategoryParent,
} from "./content-management-validation.service.js";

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

export {
  createCategory,
  deleteCategory,
  getCategory,
  getCategoryBySlug,
  listCategories,
  updateCategory,
};

