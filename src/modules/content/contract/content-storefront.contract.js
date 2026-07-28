import { defineOperation } from "@/shared/contracts/operation.js";
import {
  contentBannerListDataSchema,
  contentBannerListQuerySchema,
  contentPageSectionDetailDataSchema,
  contentPageSectionKeyParamsSchema,
  contentPageSectionListDataSchema,
  contentPageSectionListQuerySchema,
  contentVideoListDataSchema,
  contentVideoListQuerySchema,
} from "@/modules/content/validation/content-storefront.validation.js";

const commonMetadata = Object.freeze({
  owner: "content",
  audience: "storefront",
  auth: "public",
  source: "src/modules/content/contract/content-storefront.contract.js",
});

function successResponse(data) {
  return {
    status: 200,
    envelope: "success",
    data,
  };
}

const contentStorefrontOperations = Object.freeze({
  banners: Object.freeze({
    list: defineOperation({
      ...commonMetadata,
      operationId: "content.storefront.banners.list",
      method: "get",
      path: "/client/banners",
      request: { query: contentBannerListQuerySchema },
      response: successResponse(contentBannerListDataSchema),
    }),
  }),
  videos: Object.freeze({
    list: defineOperation({
      ...commonMetadata,
      operationId: "content.storefront.videos.list",
      method: "get",
      path: "/client/videos",
      request: { query: contentVideoListQuerySchema },
      response: successResponse(contentVideoListDataSchema),
    }),
  }),
  pageSections: Object.freeze({
    list: defineOperation({
      ...commonMetadata,
      operationId: "content.storefront.pageSections.list",
      method: "get",
      path: "/client/page-sections",
      request: { query: contentPageSectionListQuerySchema },
      response: successResponse(contentPageSectionListDataSchema),
    }),
    getByKey: defineOperation({
      ...commonMetadata,
      operationId: "content.storefront.pageSections.getByKey",
      method: "get",
      path: "/client/page-sections/:key",
      request: { params: contentPageSectionKeyParamsSchema },
      response: successResponse(contentPageSectionDetailDataSchema),
    }),
  }),
});

export { contentStorefrontOperations };
