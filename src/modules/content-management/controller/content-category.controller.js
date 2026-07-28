import * as service from "@/modules/content-management/service/content-management.service.js";
import { actorFrom, created, ok } from "./content-controller.helpers.js";

async function listCategories(req, res, next) {
  try {
    return ok(res, "Categories retrieved successfully", await service.listCategories(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getCategory(req, res, next) {
  try {
    return ok(res, "Category retrieved successfully", await service.getCategory(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function getCategoryBySlug(req, res, next) {
  try {
    return ok(res, "Category retrieved successfully", await service.getCategoryBySlug(req.params.slug));
  } catch (err) {
    next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    return created(res, "Category created successfully", await service.createCategory(req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    return ok(res, "Category updated successfully", await service.updateCategory(req.params.id, req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    return ok(res, "Category archived successfully", await service.deleteCategory(req.params.id, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

export {
  createCategory,
  deleteCategory,
  getCategory,
  getCategoryBySlug,
  listCategories,
  updateCategory,
};
