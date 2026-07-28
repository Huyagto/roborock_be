import prisma from "@/config/prisma.js";

import { syncKnowledgeArticles } from "./knowledge.service.js";

const PRODUCT_KNOWLEDGE_PREFIX = "catalog-product-";
const CATEGORY_ROUTE_SLUGS = {
  "may-hut-bui": "may-hut-bui-lau-nha",
};

function asText(value) {
  return String(value || "").trim();
}

function asList(value) {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function formatVnd(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return "Chưa cập nhật";
  return `${new Intl.NumberFormat("vi-VN").format(numeric)} ₫`;
}

function formatFeature(feature) {
  if (typeof feature === "string") return asText(feature);
  if (feature && typeof feature === "object") {
    const label = asText(feature.label || feature.name);
    const detail = asText(feature.detail || feature.value || feature.description);
    return [label, detail].filter(Boolean).join(": ");
  }
  return "";
}

function formatSpecification(specification) {
  if (typeof specification === "string") return asText(specification);
  if (specification && typeof specification === "object") {
    const label = asText(specification.label || specification.name);
    const detail = asText(specification.detail || specification.value || specification.description);
    return [label, detail].filter(Boolean).join(": ");
  }
  return "";
}

function buildProductKnowledgeUrl(product) {
  const productSlug = asText(product?.slug);
  const categorySlug = asText(product?.category?.slug || product?.categorySlug);
  if (!productSlug || !categorySlug) return null;
  const routeCategorySlug = CATEGORY_ROUTE_SLUGS[categorySlug] || categorySlug;
  return `/products/${routeCategorySlug}/${productSlug}`;
}

function buildProductKnowledgeArticle(product) {
  const productSlug = asText(product?.slug);
  const productName = asText(product?.name);

  if (!productSlug || !productName) {
    throw new Error("Active product knowledge requires both product slug and name.");
  }

  const featureLines = asList(product.features).map(formatFeature).filter(Boolean);
  const specificationLines = asList(product.specifications).map(formatSpecification).filter(Boolean);
  const variantLines = asList(product.variants)
    .map((variant) => {
      const name = asText(variant?.name || variant?.sku);
      const color = asText(variant?.colorName);
      const price = formatVnd(variant?.priceOnline);
      return [name, color && `Màu ${color}`, price !== "Chưa cập nhật" && price].filter(Boolean).join(" · ");
    })
    .filter(Boolean);
  const categoryName = asText(product?.category?.name || product?.categoryName || "Sản phẩm Roborock");
  const summary = asText(product?.shortDescription || product?.description) || `${productName} thuộc danh mục ${categoryName}.`;
  const lines = [
    `# ${productName}`,
    `Danh mục: ${categoryName}`,
    product?.sku ? `SKU: ${asText(product.sku)}` : null,
    `Giá online: ${formatVnd(product?.priceOnline)}`,
    `Bảo hành: ${Number(product?.warrantyMonths || 0) || 24} tháng`,
    "",
    "Mô tả",
    asText(product?.description || product?.shortDescription),
    featureLines.length ? "" : null,
    featureLines.length ? "Tính năng nổi bật" : null,
    ...featureLines.map((feature) => `- ${feature}`),
    specificationLines.length ? "" : null,
    specificationLines.length ? "Thông số" : null,
    ...specificationLines.map((specification) => `- ${specification}`),
    variantLines.length ? "" : null,
    variantLines.length ? "Biến thể đang bán" : null,
    ...variantLines.map((variant) => `- ${variant}`),
  ].filter((line) => line !== null && line !== undefined);
  const tags = [...new Set([
    categoryName,
    productName,
    productSlug,
    ...featureLines,
    ...specificationLines.map((item) => item.split(":")[0]),
  ])].filter(Boolean);

  return {
    slug: `${PRODUCT_KNOWLEDGE_PREFIX}${productSlug}`,
    title: productName,
    summary: summary.slice(0, 500),
    content: lines.join("\n"),
    category: "PRODUCT_GUIDE",
    status: "PUBLISHED",
    tags,
    metadata: {
      source: "catalog",
      entityType: "product",
      productId: Number(product.id),
      productSlug,
      productUpdatedAt: product.updatedAt ? new Date(product.updatedAt).toISOString() : null,
    },
    sourceUrl: buildProductKnowledgeUrl(product),
  };
}

async function syncProductKnowledge() {
  const [products, existingArticles] = await Promise.all([
    prisma.product.findMany({
      where: {
        status: "ACTIVE",
        displayStatus: "ACTIVE",
        deletedAt: null,
      },
      include: {
        category: true,
        variants: {
          where: { status: "ACTIVE" },
          orderBy: { sortOrder: "asc" },
        },
      },
      orderBy: [{ categoryId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.knowledgeArticle.findMany({
      where: {
        slug: { startsWith: PRODUCT_KNOWLEDGE_PREFIX },
      },
      select: {
        id: true,
        slug: true,
      },
    }),
  ]);

  const articles = products.map(buildProductKnowledgeArticle);
  const currentSlugs = new Set(articles.map((article) => article.slug));
  const staleArticleIds = existingArticles
    .filter((article) => !currentSlugs.has(article.slug))
    .map((article) => article.id);
  const results = await syncKnowledgeArticles(articles);
  let archived = 0;

  if (staleArticleIds.length) {
    const result = await prisma.knowledgeArticle.updateMany({
      where: {
        id: { in: staleArticleIds },
      },
      data: {
        status: "ARCHIVED",
        reindexNeeded: false,
      },
    });
    archived = result.count;
  }

  return {
    totalProducts: products.length,
    created: results.filter((result) => result.action === "created").length,
    updated: results.filter((result) => result.action === "updated").length,
    reindexed: results.filter((result) => result.action === "reindexed").length,
    unchanged: results.filter((result) => result.action === "unchanged").length,
    indexed: results.filter((result) => result.indexed).length,
    pendingReindex: results.filter((result) => !result.indexed).length,
    archived,
    results,
  };
}

export {
  PRODUCT_KNOWLEDGE_PREFIX,
  buildProductKnowledgeArticle,
  buildProductKnowledgeUrl,
  syncProductKnowledge,
};
