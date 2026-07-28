import prisma from "@/config/prisma.js";

import {
  buildKnowledgeChunks,
  chunkArticleContent,
  embedTexts,
} from "./knowledge.ingest.js";
import { searchKnowledgeChunks } from "./knowledge.search.js";

function normalizeArticleInput(payload = {}) {
  return {
    slug: String(payload.slug || "").trim(),
    title: String(payload.title || "").trim(),
    summary: payload.summary == null ? null : String(payload.summary).trim(),
    content: String(payload.content || "").trim(),
    category: String(payload.category || "").trim().toUpperCase(),
    status: String(payload.status || "DRAFT").trim().toUpperCase(),
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : null,
    sourceUrl: payload.sourceUrl == null ? null : String(payload.sourceUrl).trim(),
  };
}

function assertArticlePayload(payload) {
  if (!payload.slug) throw { status: 400, message: "Knowledge article slug is required" };
  if (!payload.title) throw { status: 400, message: "Knowledge article title is required" };
  if (!payload.content) throw { status: 400, message: "Knowledge article content is required" };
  if (!payload.category) throw { status: 400, message: "Knowledge article category is required" };
}

function hasEmbedding(chunk) {
  return Array.isArray(chunk?.embedding) && chunk.embedding.length > 0;
}

function sortJsonValue(value) {
  if (Array.isArray(value)) {
    return value.map(sortJsonValue);
  }
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = sortJsonValue(value[key]);
        return result;
      }, {});
  }
  return value;
}

function stableJsonStringify(value) {
  return JSON.stringify(sortJsonValue(value));
}

function knowledgeArticleValuesMatch(current, next) {
  return (
    current.title === next.title &&
    current.summary === next.summary &&
    current.content === next.content &&
    current.category === next.category &&
    current.status === next.status &&
    current.sourceUrl === next.sourceUrl &&
    stableJsonStringify(current.tags || []) === stableJsonStringify(next.tags || []) &&
    stableJsonStringify(current.metadata || null) === stableJsonStringify(next.metadata || null)
  );
}

async function persistArticleChunks(articleId, chunks) {
  const vectorsReady = chunks.length > 0 && chunks.every(hasEmbedding);

  await prisma.$transaction(async (tx) => {
    await tx.knowledgeChunk.deleteMany({
      where: { articleId },
    });

    if (chunks.length) {
      await tx.knowledgeChunk.createMany({
        data: chunks.map((chunk) => ({
          articleId,
          chunkIndex: chunk.chunkIndex,
          heading: chunk.heading,
          content: chunk.content,
          contentHash: chunk.contentHash,
          tokenCount: chunk.tokenCount,
          embedding: chunk.embedding,
          searchText: chunk.searchText,
          metadata: null,
        })),
      });
    }

    await tx.knowledgeArticle.update({
      where: { id: articleId },
      data: {
        indexedAt: vectorsReady ? new Date() : null,
        reindexNeeded: !vectorsReady,
      },
    });
  });

  return prisma.knowledgeArticle.findUnique({
    where: { id: articleId },
    include: {
      chunks: {
        orderBy: { chunkIndex: "asc" },
      },
    },
  });
}

async function reindexArticleById(articleId) {
  const article = await prisma.knowledgeArticle.findUnique({
    where: { id: Number(articleId) },
  });

  if (!article) {
    throw { status: 404, message: "Knowledge article not found" };
  }

  const chunks = await buildKnowledgeChunks(article.content);

  return persistArticleChunks(article.id, chunks);
}

async function createArticle(payload) {
  const normalized = normalizeArticleInput(payload);
  assertArticlePayload(normalized);

  const article = await prisma.knowledgeArticle.create({
    data: normalized,
  });

  return reindexArticleById(article.id);
}

async function updateArticle(articleId, payload) {
  const current = await prisma.knowledgeArticle.findUnique({
    where: { id: Number(articleId) },
  });

  if (!current) {
    throw { status: 404, message: "Knowledge article not found" };
  }

  const nextPayload = normalizeArticleInput({
    ...current,
    ...payload,
  });
  assertArticlePayload(nextPayload);

  await prisma.knowledgeArticle.update({
    where: { id: current.id },
    data: {
      ...nextPayload,
      reindexNeeded: true,
    },
  });

  return reindexArticleById(current.id);
}

async function syncKnowledgeArticles(articles = []) {
  const pendingIndexes = [];
  const results = [];

  for (const rawArticle of Array.isArray(articles) ? articles : []) {
    const article = normalizeArticleInput(rawArticle);
    assertArticlePayload(article);

    const current = await prisma.knowledgeArticle.findUnique({
      where: { slug: article.slug },
    });

    if (current && knowledgeArticleValuesMatch(current, article) && !current.reindexNeeded) {
      results.push({
        id: current.id,
        slug: current.slug,
        action: "unchanged",
        chunkCount: null,
        indexed: true,
      });
      continue;
    }

    const savedArticle = current
      ? await prisma.knowledgeArticle.update({
          where: { id: current.id },
          data: {
            ...article,
            reindexNeeded: true,
          },
        })
      : await prisma.knowledgeArticle.create({
          data: {
            ...article,
            reindexNeeded: true,
          },
        });

    const result = {
      id: savedArticle.id,
      slug: savedArticle.slug,
      action: current
        ? (current.reindexNeeded && knowledgeArticleValuesMatch(current, article) ? "reindexed" : "updated")
        : "created",
      chunkCount: 0,
      indexed: false,
    };
    results.push(result);
    pendingIndexes.push({ article: savedArticle, result });
  }

  if (!pendingIndexes.length) return results;

  const chunkGroups = pendingIndexes.map(({ article, result }) => ({
    article,
    result,
    chunks: chunkArticleContent(article.content),
  }));
  const embeddingInputs = chunkGroups.flatMap(({ chunks }) => chunks.map((chunk) => chunk.content));
  const embeddings = await embedTexts(embeddingInputs);
  let embeddingIndex = 0;

  for (const group of chunkGroups) {
    const chunks = group.chunks.map((chunk) => ({
      ...chunk,
      embedding: Array.isArray(embeddings) ? embeddings[embeddingIndex++] || null : null,
    }));
    const indexedArticle = await persistArticleChunks(group.article.id, chunks);
    group.result.chunkCount = chunks.length;
    group.result.indexed = !indexedArticle?.reindexNeeded;
  }

  return results;
}

async function upsertKnowledgeArticle(payload) {
  const [result] = await syncKnowledgeArticles([payload]);
  return getArticle(result.id);
}

async function listArticles(query = {}) {
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
  const where = {
    ...(query.category ? { category: String(query.category).trim().toUpperCase() } : {}),
    ...(query.status ? { status: String(query.status).trim().toUpperCase() } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: String(query.search).trim(), mode: "insensitive" } },
            { summary: { contains: String(query.search).trim(), mode: "insensitive" } },
            { content: { contains: String(query.search).trim(), mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.knowledgeArticle.findMany({
      where,
      include: {
        _count: {
          select: { chunks: true },
        },
      },
      orderBy: [{ updatedAt: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.knowledgeArticle.count({ where }),
  ]);

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

async function getArticle(articleId) {
  const article = await prisma.knowledgeArticle.findUnique({
    where: { id: Number(articleId) },
    include: {
      chunks: { orderBy: { chunkIndex: "asc" } },
    },
  });

  if (!article) {
    throw { status: 404, message: "Knowledge article not found", code: "RESOURCE_NOT_FOUND" };
  }

  return article;
}

async function searchKnowledgeBase(query, options = {}) {
  return searchKnowledgeChunks(query, options);
}

export {
  createArticle,
  getArticle,
  knowledgeArticleValuesMatch,
  listArticles,
  reindexArticleById,
  searchKnowledgeBase,
  syncKnowledgeArticles,
  upsertKnowledgeArticle,
  updateArticle,
};
