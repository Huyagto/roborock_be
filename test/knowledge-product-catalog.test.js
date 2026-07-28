import assert from "node:assert/strict";
import test from "node:test";

import {
  buildProductKnowledgeArticle,
  buildProductKnowledgeUrl,
} from "../src/modules/knowledge/service/knowledge-product-catalog.service.js";

const product = {
  id: 42,
  name: "Roborock Q7 Pro Max+",
  slug: "roborock-q7-pro-max-plus",
  sku: "RR-Q7-PRO-MAX-PLUS",
  shortDescription: "Robot hút bụi lau nhà có dock tự đổ bụi.",
  description: "Phù hợp căn hộ có nhiều tóc và thảm.",
  features: [
    "Chổi chính chống rối kép, phù hợp nhà có thú cưng.",
    "Tự động tăng lực hút khi làm sạch thảm.",
  ],
  specifications: [
    { label: "Lực hút tối đa", detail: "13.000 Pa" },
    { label: "Diện tích sử dụng", detail: "~220 m²" },
  ],
  priceOnline: "7990000",
  pricePos: "8290000",
  warrantyMonths: 24,
  updatedAt: new Date("2026-07-28T00:00:00.000Z"),
  category: {
    name: "Robot Hút Bụi",
    slug: "robot-hut-bui",
  },
  variants: [
    {
      name: "Roborock Q7 Pro Max+ - Đen",
      sku: "RR-Q7-BLACK",
      colorName: "Đen",
      priceOnline: "7990000",
    },
  ],
};

test("catalog product knowledge uses real product attributes and its public route", () => {
  const article = buildProductKnowledgeArticle(product);

  assert.equal(article.slug, "catalog-product-roborock-q7-pro-max-plus");
  assert.equal(article.category, "PRODUCT_GUIDE");
  assert.equal(article.status, "PUBLISHED");
  assert.equal(article.sourceUrl, "/products/robot-hut-bui/roborock-q7-pro-max-plus");
  assert.deepEqual(article.metadata, {
    source: "catalog",
    entityType: "product",
    productId: 42,
    productSlug: "roborock-q7-pro-max-plus",
    productUpdatedAt: "2026-07-28T00:00:00.000Z",
  });
  assert.match(article.content, /Lực hút tối đa: 13\.000 Pa/);
  assert.match(article.content, /Chổi chính chống rối kép/);
  assert.match(article.content, /7\.990\.000/);
});

test("catalog product links follow the customer route alias for vacuum cleaners", () => {
  const href = buildProductKnowledgeUrl({
    slug: "roborock-flexi-pro",
    category: { slug: "may-hut-bui" },
  });

  assert.equal(href, "/products/may-hut-bui-lau-nha/roborock-flexi-pro");
});
