import { createHash } from "node:crypto";

import env from "@/config/env.js";
import { getOpenAIClient } from "@/shared/services/openai.service.js";

function normalizeText(value) {
  return String(value || "").replace(/\r\n/g, "\n").trim();
}

function normalizeSearchText(value) {
  return normalizeText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function estimateTokenCount(value) {
  return Math.max(1, Math.ceil(String(value || "").length / 4));
}

function splitIntoParagraphs(content) {
  return normalizeText(content)
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function createContentHash(content) {
  return createHash("sha256").update(String(content || "")).digest("hex");
}

function chunkArticleContent(content) {
  const maxChunkChars = Math.max(280, Number(env.CHAT_ASSISTANT_MAX_CHUNK_CHARS || 900));
  const overlapChars = Math.max(0, Number(env.CHAT_ASSISTANT_CHUNK_OVERLAP || 140));
  const paragraphs = splitIntoParagraphs(content);

  if (!paragraphs.length) {
    return [];
  }

  const chunks = [];
  let buffer = "";
  let chunkIndex = 0;

  const flushBuffer = () => {
    const normalizedBuffer = normalizeText(buffer);
    if (!normalizedBuffer) return;

    chunks.push({
      chunkIndex,
      heading: null,
      content: normalizedBuffer,
      contentHash: createContentHash(normalizedBuffer),
      tokenCount: estimateTokenCount(normalizedBuffer),
      searchText: normalizeSearchText(normalizedBuffer),
    });
    chunkIndex += 1;
  };

  for (const paragraph of paragraphs) {
    const candidate = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
    if (candidate.length <= maxChunkChars) {
      buffer = candidate;
      continue;
    }

    flushBuffer();
    const overlap = overlapChars > 0 ? buffer.slice(Math.max(0, buffer.length - overlapChars)).trim() : "";
    buffer = overlap ? `${overlap}\n\n${paragraph}` : paragraph;

    while (buffer.length > maxChunkChars) {
      const slice = buffer.slice(0, maxChunkChars);
      const breakIndex = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("\n"), slice.lastIndexOf(" "));
      const splitIndex = breakIndex >= Math.floor(maxChunkChars * 0.55) ? breakIndex + 1 : maxChunkChars;
      const head = buffer.slice(0, splitIndex).trim();
      chunks.push({
        chunkIndex,
        heading: null,
        content: head,
        contentHash: createContentHash(head),
        tokenCount: estimateTokenCount(head),
        searchText: normalizeSearchText(head),
      });
      chunkIndex += 1;
      buffer = buffer.slice(Math.max(0, splitIndex - overlapChars)).trim();
    }
  }

  flushBuffer();

  return chunks;
}

async function embedText(text) {
  const openai = getOpenAIClient();
  if (!openai || !text) return null;

  try {
    const response = await openai.embeddings.create({
      model: env.CHAT_ASSISTANT_EMBEDDING_MODEL,
      input: text,
    });

    return Array.isArray(response?.data?.[0]?.embedding) ? response.data[0].embedding : null;
  } catch (error) {
    console.error("Knowledge embedding failed:", error?.message || error);
    return null;
  }
}

async function buildKnowledgeChunks(content) {
  const chunks = chunkArticleContent(content);
  if (!chunks.length) return [];

  const embeddings = await Promise.all(chunks.map((chunk) => embedText(chunk.content)));

  return chunks.map((chunk, index) => ({
    ...chunk,
    embedding: embeddings[index],
  }));
}

export {
  buildKnowledgeChunks,
  chunkArticleContent,
  createContentHash,
  embedText,
  estimateTokenCount,
  normalizeText,
  normalizeSearchText,
};
