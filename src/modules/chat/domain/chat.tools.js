import prisma from "@/config/prisma.js";
import { createCustomerTicketRecord } from "@/modules/support/service/tickets/support-ticket-create.service.js";

import { searchKnowledgeBase } from "@/modules/knowledge/service/knowledge.service.js";
import { recommendProducts } from "../service/chat-product-recommendation.service.js";

function normalizeProduct(product) {
  if (!product) return null;

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    badge: product.badge,
    shortDescription: product.shortDescription,
    description: product.description,
    priceOnline: product.priceOnline,
    pricePos: product.pricePos,
    warrantyMonths: product.warrantyMonths,
    thumbnail: product.thumbnail || product.images?.find((item) => item.isPrimary)?.imageUrl || null,
    category: product.category ? { id: product.category.id, name: product.category.name, slug: product.category.slug } : null,
    variants: Array.isArray(product.variants)
      ? product.variants.map((variant) => ({
          id: variant.id,
          name: variant.name,
          sku: variant.sku,
          colorName: variant.colorName,
          priceOnline: variant.priceOnline,
        }))
      : [],
  };
}

function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase();
}

function getRecommendationScore(product, query) {
  const haystack = normalizeSearchText(`${product.name} ${product.shortDescription} ${product.description}`);
  const normalizedQuery = normalizeSearchText(query);
  let score = 0;

  if (/(thu cung|long thu|long cho|long meo|chong roi|toc roi)/.test(normalizedQuery)) {
    if (/(chong roi|duodivide|duoroller|giam quan|khong roi)/.test(haystack)) score += 12;
    if (/(18500|25000|22000|35000|36000)\s*pa/.test(haystack)) score += 4;
    if (/(tram|dock|tu dong hut rac|giat|say)/.test(haystack)) score += 3;
  }

  if (/(tham|carpet)/.test(normalizedQuery) && /(tham|carpet|tang luc hut|adaptilift)/.test(haystack)) score += 7;
  if (/(nha nho|can ho)/.test(normalizedQuery) && /(mong|nho gon|slim)/.test(haystack)) score += 4;

  return score;
}

async function searchProducts(query) {
  const keyword = String(query || "").trim();
  if (!keyword) return [];

  const products = await prisma.product.findMany({
    where: {
      status: "ACTIVE",
      displayStatus: "ACTIVE",
      OR: [
        { name: { contains: keyword, mode: "insensitive" } },
        { slug: { contains: keyword, mode: "insensitive" } },
        { sku: { contains: keyword, mode: "insensitive" } },
        { shortDescription: { contains: keyword, mode: "insensitive" } },
      ],
    },
    include: {
      category: true,
      images: {
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
        take: 1,
      },
      variants: {
        where: { status: "ACTIVE" },
        orderBy: { sortOrder: "asc" },
      },
    },
    take: 6,
  });

  if (products.length) return products.map(normalizeProduct);

  const recommendationCandidates = await prisma.product.findMany({
    where: { status: "ACTIVE", displayStatus: "ACTIVE" },
    include: {
      category: true,
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
      variants: { where: { status: "ACTIVE" }, orderBy: { sortOrder: "asc" } },
    },
    take: 100,
  });

  return recommendationCandidates
    .map((product) => ({ product, score: getRecommendationScore(product, keyword) }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || Number(right.product.priceOnline || 0) - Number(left.product.priceOnline || 0))
    .slice(0, 3)
    .map((item) => normalizeProduct(item.product));
}

async function getProductDetail(identifier) {
  const value = String(identifier || "").trim();
  if (!value) return null;

  const product = await prisma.product.findFirst({
    where: {
      OR: [
        { slug: value },
        { sku: value },
        Number.isFinite(Number(value)) ? { id: Number(value) } : undefined,
      ].filter(Boolean),
    },
    include: {
      category: true,
      images: {
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
      },
      variants: {
        where: { status: "ACTIVE" },
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  return normalizeProduct(product);
}

async function compareProducts(identifiers = []) {
  const candidates = Array.isArray(identifiers) ? identifiers : [];
  const items = await Promise.all(candidates.slice(0, 3).map((item) => getProductDetail(item)));
  return items.filter(Boolean);
}

async function getRecentOrders(customerId) {
  if (!customerId) return [];

  return prisma.order.findMany({
    where: { customerId: Number(customerId) },
    include: {
      branch: true,
      items: {
        include: {
          product: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
}

async function findOrderByCode(customerId, code) {
  const orderCode = String(code || "").trim();
  if (!orderCode || !customerId) return null;

  return prisma.order.findFirst({
    where: {
      customerId: Number(customerId),
      code: {
        contains: orderCode,
        mode: "insensitive",
      },
    },
    include: {
      branch: true,
      items: {
        include: {
          product: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

async function getPolicyArticle(category, search = "") {
  const normalizedCategory = String(category || "").trim().toUpperCase();
  const result = await prisma.knowledgeArticle.findFirst({
    where: {
      status: "PUBLISHED",
      category: normalizedCategory || undefined,
      ...(search
        ? {
            OR: [
              { title: { contains: String(search).trim(), mode: "insensitive" } },
              { summary: { contains: String(search).trim(), mode: "insensitive" } },
              { content: { contains: String(search).trim(), mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
  });

  return result;
}

async function createSupportTicket({ customerId, subject, message, orderId = null, productId = null, metadata = null }) {
  if (!customerId) {
    throw { status: 400, message: "Customer id is required to create support ticket" };
  }

  return createCustomerTicketRecord(
    customerId,
    {
      type: "ORDER_SUPPORT",
      subject: String(subject || "Hỗ trợ từ AI Assistant").slice(0, 200),
      message: String(message || "").trim(),
      orderId: orderId ? Number(orderId) : null,
      productId: productId ? Number(productId) : null,
    },
    { source: "chat-assistant", metadata },
  );
}

async function createServiceTicket({ customerId, subject, message, orderId = null, productId = null, metadata = null, type = "PRODUCT_FAULT" }) {
  if (!customerId) {
    throw { status: 400, message: "Customer id is required to create service ticket" };
  }

  return prisma.customerTicket.create({
    data: {
      customerId: Number(customerId),
      type,
      subject: String(subject || "Yêu cầu service từ AI Assistant").slice(0, 200),
      message: String(message || "").trim(),
      orderId: orderId ? Number(orderId) : null,
      productId: productId ? Number(productId) : null,
      source: "chat-assistant",
      metadata,
    },
  });
}

export {
  compareProducts,
  createServiceTicket,
  createSupportTicket,
  findOrderByCode,
  getPolicyArticle,
  getProductDetail,
  getRecentOrders,
  recommendProducts,
  searchKnowledgeBase,
  searchProducts,
};
