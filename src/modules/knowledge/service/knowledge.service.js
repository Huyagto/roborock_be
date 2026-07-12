import prisma from "@/config/prisma.js";

import { buildKnowledgeChunks } from "./knowledge.ingest.js";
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

async function reindexArticleById(articleId) {
  const article = await prisma.knowledgeArticle.findUnique({
    where: { id: Number(articleId) },
  });

  if (!article) {
    throw { status: 404, message: "Knowledge article not found" };
  }

  const chunks = await buildKnowledgeChunks(article.content);

  await prisma.$transaction(async (tx) => {
    await tx.knowledgeChunk.deleteMany({
      where: { articleId: article.id },
    });

    if (chunks.length) {
      await tx.knowledgeChunk.createMany({
        data: chunks.map((chunk) => ({
          articleId: article.id,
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
      where: { id: article.id },
      data: {
        indexedAt: new Date(),
        reindexNeeded: false,
      },
    });
  });

  return prisma.knowledgeArticle.findUnique({
    where: { id: article.id },
    include: {
      chunks: {
        orderBy: { chunkIndex: "asc" },
      },
    },
  });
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
  listArticles,
  reindexArticleById,
  searchKnowledgeBase,
  updateArticle,
};
