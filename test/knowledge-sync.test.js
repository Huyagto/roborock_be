import assert from "node:assert/strict";
import test from "node:test";

import { knowledgeArticleValuesMatch } from "../src/modules/knowledge/service/knowledge.service.js";

test("knowledge sync treats JSON metadata with different key order as unchanged", () => {
  const current = {
    title: "Robot Q7",
    summary: "Tư vấn robot",
    content: "Nội dung sản phẩm",
    category: "PRODUCT_GUIDE",
    status: "PUBLISHED",
    sourceUrl: "/products/robot-hut-bui/roborock-q7",
    tags: ["robot", "q7"],
    metadata: {
      source: "catalog",
      productId: 3,
      entityType: "product",
      productSlug: "roborock-q7",
    },
  };
  const next = {
    ...current,
    metadata: {
      source: "catalog",
      entityType: "product",
      productId: 3,
      productSlug: "roborock-q7",
    },
  };

  assert.equal(knowledgeArticleValuesMatch(current, next), true);
});
