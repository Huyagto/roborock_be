import { defineOperation } from "@/shared/contracts/operation.js";
import {
  locationsStorefrontBranchesListDataSchema,
  locationsStorefrontBranchesListQuerySchema,
} from "@/modules/locations/validation/locations-storefront.validation.js";

const locationsStorefrontOperations = Object.freeze({
  branches: Object.freeze({
    list: defineOperation({
      operationId: "locations.storefront.branches.list",
      owner: "locations",
      audience: "storefront",
      auth: "public",
      method: "get",
      path: "/client/branches",
      request: {
        query: locationsStorefrontBranchesListQuerySchema,
      },
      response: {
        status: 200,
        envelope: "success",
        data: locationsStorefrontBranchesListDataSchema,
      },
      source:
        "src/modules/locations/contract/locations-storefront.contract.js",
    }),
  }),
});

export { locationsStorefrontOperations };
