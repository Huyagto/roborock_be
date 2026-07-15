import env from "@/config/env.js";
import prisma from "@/config/prisma.js";

import { embedText, normalizeSearchText } from "./knowledge.ingest.js";

function cosineSimilarity(left = [], right = []) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || !left.length) {
    return 0;
  }

  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < left.length; index += 1) {
    const a = Number(left[index] || 0);
    const b = Number(right[index] || 0);
    dot += a * b;
    leftMagnitude += a * a;
    rightMagnitude += b * b;
  }

  if (!leftMagnitude || !rightMagnitude) return 0;
  return dot / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
}

function scoreLexicalMatch(query, content) {
  const normalizedQuery = normalizeSearchText(query);
  const normalizedContent = normalizeSearchText(content);
  if (!normalizedQuery || !normalizedContent) return 0;

  const keywords = [...new Set(normalizedQuery.split(/\s+/).filter((item) => item.length >= 2))];
  if (!keywords.length) return 0;

  const matchedKeywords = keywords.filter((keyword) => normalizedContent.includes(keyword)).length;
  return matchedKeywords / keywords.length;
}

async function searchKnowledgeChunks(query, options = {}) {
  const topK = Math.max(1, Number(options.topK || env.CHAT_ASSISTANT_RAG_TOP_K || 6));
  const categoryFilter = Array.isArray(options.categories) && options.categories.length
    ? { in: options.categories }
    : undefined;

  const chunks = await prisma.knowledgeChunk.findMany({
    where: {
      article: {
        status: "PUBLISHED",
        ...(categoryFilter ? { category: categoryFilter } : {}),
      },
    },
    include: {
      article: true,
    },
    take: Math.max(topK * 8, 24),
    orderBy: [{ updatedAt: "desc" }, { chunkIndex: "asc" }],
  });

  if (!chunks.length) return [];

  const queryEmbedding = await embedText(query);

  return chunks
    .map((chunk) => {
      const lexicalScore = scoreLexicalMatch(query, chunk.searchText || chunk.content);
      const vectorScore = queryEmbedding && Array.isArray(chunk.embedding)
        ? cosineSimilarity(queryEmbedding, chunk.embedding)
        : 0;
      const score = lexicalScore * 0.55 + vectorScore * 0.45;

      return {
        id: chunk.id,
        score,
        content: chunk.content,
        articleId: chunk.articleId,
        articleTitle: chunk.article.title,
        articleSlug: chunk.article.slug,
        category: chunk.article.category,
        sourceUrl: chunk.article.sourceUrl,
        summary: chunk.article.summary,
      };
    })
    .filter((chunk) => chunk.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, topK);
}

export { searchKnowledgeChunks };
