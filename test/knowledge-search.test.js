import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const searchPath = path.join(directory, "../src/modules/knowledge/service/knowledge.search.js");

function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

test("vector search considers the full configured candidate set instead of only recent chunks", async () => {
  const chunks = Array.from({ length: 60 }, (_, index) => ({
    id: index + 1,
    articleId: index + 1,
    chunkIndex: 0,
    content: index === 59 ? "Robot dành cho nhà có thú cưng và nhiều tóc." : "Nội dung chung không liên quan.",
    searchText: index === 59 ? "robot danh cho nha co thu cung va nhieu toc" : "noi dung chung khong lien quan",
    embedding: index === 59 ? [1, 0] : [0, 1],
    article: {
      title: index === 59 ? "Tư vấn robot cho thú cưng" : `Bài viết ${index + 1}`,
      slug: `article-${index + 1}`,
      category: "PRODUCT_GUIDE",
      sourceUrl: null,
      summary: null,
    },
  }));
  let requestedTake = 0;
  const module = await loadModuleWithMocks(searchPath, {
    "@/config/env.js": {
      default: {
        CHAT_ASSISTANT_RAG_TOP_K: 2,
        CHAT_ASSISTANT_RAG_CANDIDATE_LIMIT: 120,
      },
    },
    "@/config/prisma.js": {
      default: {
        knowledgeChunk: {
          findMany: async (args) => {
            requestedTake = args.take;
            return chunks.slice(0, args.take);
          },
        },
      },
    },
    "./knowledge.ingest.js": {
      embedText: async () => [1, 0],
      normalizeSearchText,
    },
  });

  const results = await module.searchKnowledgeChunks("robot cho thú cưng");

  assert.ok(requestedTake >= 60);
  assert.equal(results[0].id, 60);
});
