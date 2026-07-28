import {
  findCategories as findManagedCategories,
  findCategoryBySlug as findManagedCategoryBySlug,
} from "@/modules/content-management/repository/content-category.repository.js";
import {
  findProductBySlug as findManagedProductBySlug,
  findProducts as findManagedProducts,
} from "@/modules/content-management/repository/content-product.repository.js";

// Transitional persistence boundary: storefront services depend only on their
// own repository. The existing admin repositories remain the implementation
// until catalog persistence is moved out of content-management.
function findProducts(query) {
  return findManagedProducts(query);
}

function findProductBySlug(slug) {
  return findManagedProductBySlug(slug);
}

function findCategories(query) {
  return findManagedCategories(query);
}

function findCategoryBySlug(slug, includeChildren) {
  return findManagedCategoryBySlug(slug, includeChildren);
}

export {
  findCategories,
  findCategoryBySlug,
  findProductBySlug,
  findProducts,
};
