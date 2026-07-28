import { defineOperation } from "@/shared/contracts/operation.js";
import {
  catalogCategoryDetailDataSchema,
  catalogCategoryListDataSchema,
  catalogProductDetailDataSchema,
  catalogProductListDataSchema,
  catalogSlugParamsSchema,
  categoryQuerySchema,
  productListQuerySchema,
} from "@/modules/catalog/validation/catalog-storefront.validation.js";

const commonMetadata = Object.freeze({
  owner: "catalog",
  audience: "storefront",
  auth: "public",
  source: "src/modules/catalog/contract/catalog-storefront.contract.js",
});

function successResponse(data) {
  return {
    status: 200,
    envelope: "success",
    data,
  };
}

const catalogStorefrontOperations = Object.freeze({
  categories: Object.freeze({
    list: defineOperation({
      ...commonMetadata,
      operationId: "catalog.storefront.categories.list",
      method: "get",
      path: "/client/categories",
      request: { query: categoryQuerySchema },
      response: successResponse(catalogCategoryListDataSchema),
    }),
    getBySlug: defineOperation({
      ...commonMetadata,
      operationId: "catalog.storefront.categories.getBySlug",
      method: "get",
      path: "/client/categories/:slug",
      request: { params: catalogSlugParamsSchema },
      response: successResponse(catalogCategoryDetailDataSchema),
    }),
  }),
  products: Object.freeze({
    list: defineOperation({
      ...commonMetadata,
      operationId: "catalog.storefront.products.list",
      method: "get",
      path: "/client/products",
      request: { query: productListQuerySchema },
      response: successResponse(catalogProductListDataSchema),
    }),
    getBySlug: defineOperation({
      ...commonMetadata,
      operationId: "catalog.storefront.products.getBySlug",
      method: "get",
      path: "/client/products/:slug",
      request: { params: catalogSlugParamsSchema },
      response: successResponse(catalogProductDetailDataSchema),
    }),
  }),
});

export { catalogStorefrontOperations };
