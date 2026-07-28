import assert from "node:assert/strict";
import test from "node:test";

import { buildKnowledgeChunks } from "../src/modules/knowledge/service/knowledge.ingest.js";

test("knowledge ingestion embeds every generated chunk through one batch operation", async () => {
  const content = Array.from(
    { length: 3 },
    (_, index) => `Đoạn kiến thức số ${index + 1}. ${"Thông tin sản phẩm đã xác thực. ".repeat(24)}`,
  ).join("\n\n");
  const calls = [];

  const chunks = await buildKnowledgeChunks(content, {
    embedTexts: async (texts) => {
      calls.push(texts);
      return texts.map((_, index) => [index + 1, 0.5]);
    },
  });

  assert.ok(chunks.length >= 2);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, chunks.length);
  assert.deepEqual(chunks.map((chunk) => chunk.embedding), chunks.map((_, index) => [index + 1, 0.5]));
});
