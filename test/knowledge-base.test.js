import assert from "node:assert/strict";
import test from "node:test";

import { KNOWLEDGE_ARTICLES } from "../scripts/seed-knowledge-base.mjs";
import {
  chunkArticleContent,
  normalizeSearchText,
} from "../src/modules/knowledge/service/knowledge.ingest.js";

test("website knowledge base has unique, publishable articles", () => {
  const slugs = KNOWLEDGE_ARTICLES.map((article) => article.slug);

  assert.equal(new Set(slugs).size, slugs.length);
  assert.ok(KNOWLEDGE_ARTICLES.length >= 29);

  for (const article of KNOWLEDGE_ARTICLES) {
    assert.equal(article.status, "PUBLISHED");
    assert.ok(article.title.length >= 5);
    assert.ok(article.summary.length >= 20);
    assert.ok(article.content.trim().length >= 200);
    assert.ok(chunkArticleContent(article.content).length > 0);
  }
});

test("knowledge base covers the full customer website journey", () => {
  const content = KNOWLEDGE_ARTICLES
    .map((article) => `${article.title}\n${article.summary}\n${article.content}\n${JSON.stringify(article.metadata || {})}`)
    .join("\n")
    .toLowerCase();

  for (const topic of ["giỏ hàng", "checkout", "mã giảm giá", "địa chỉ", "cửa hàng", "thông báo", "hủy đơn", "phụ kiện", "vệ sinh", "điều hướng"]) {
    assert.ok(content.includes(topic), `Missing customer journey topic: ${topic}`);
  }
});

test("website knowledge base covers the customer support topics", () => {
  const categories = new Set(KNOWLEDGE_ARTICLES.map((article) => article.category));
  const requiredCategories = [
    "WEBSITE_HELP",
    "PRODUCT_GUIDE",
    "PRODUCT_COMPARISON",
    "ORDER_GUIDE",
    "PAYMENT",
    "SHIPPING",
    "WARRANTY",
    "RETURN_POLICY",
    "TROUBLESHOOTING",
    "FAQ",
  ];

  for (const category of requiredCategories) {
    assert.ok(categories.has(category), `Missing knowledge category: ${category}`);
  }
});

test("knowledge search normalization matches Vietnamese with or without accents", () => {
  assert.equal(normalizeSearchText("Bảo hành và khiếu nại"), "bao hanh va khieu nai");
  assert.equal(normalizeSearchText("bao hanh va khieu nai"), "bao hanh va khieu nai");
});
