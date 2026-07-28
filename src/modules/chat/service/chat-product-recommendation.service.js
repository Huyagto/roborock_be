import prisma from "@/config/prisma.js";

import { normalizeText } from "../domain/chat.intent.js";

const CATEGORY_ROUTE_SLUGS = {
  "may-hut-bui": "may-hut-bui-lau-nha",
};

const STOP_WORDS = new Set([
  "cho",
  "toi",
  "minh",
  "voi",
  "mot",
  "nhung",
  "robot",
  "san",
  "pham",
  "tu",
  "van",
  "giup",
  "can",
  "nha",
  "co",
  "va",
  "la",
  "the",
  "nao",
]);

const NEEDS = [
  {
    key: "pets",
    label: "nhà có thú cưng",
    queryPattern: /(?:thu cung|cho meo|pet|long thu)/,
    productPattern: /(?:thu cung|long thu|pet|chong roi|tranh.{0,24}thu)/,
  },
  {
    key: "hair",
    label: "nhiều tóc hoặc lông",
    queryPattern: /(?:nhieu toc|toc dai|long|toc roi)/,
    productPattern: /(?:chong roi|anti.?tangle|duodivide|toc|long)/,
  },
  {
    key: "carpet",
    label: "làm sạch thảm",
    queryPattern: /(?:tham|carpet)/,
    productPattern: /(?:tham|carpet|nang gie|tang luc hut)/,
  },
  {
    key: "mopping",
    label: "hút và lau sàn",
    queryPattern: /(?:lau san|lau nha|vet ban|gie lau)/,
    productPattern: /(?:lau|gie|mop|vet ban)/,
  },
  {
    key: "autoMaintenance",
    label: "giảm công vệ sinh thủ công",
    queryPattern: /(?:tu dong|ranh tay|do bui|giat gie|tu ve sinh)/,
    productPattern: /(?:tu dong do bui|tu do bui|tu giat|tu lam sach|dock|ranh tay|cap xa nuoc)/,
  },
  {
    key: "obstacles",
    label: "tránh vật cản",
    queryPattern: /(?:vat can|tre nho|do dac|tranh)/,
    productPattern: /(?:tranh.{0,24}vat can|nhan dien|starlight|reactive|3d tof|camera)/,
  },
  {
    key: "lowFurniture",
    label: "làm sạch gầm thấp",
    queryPattern: /(?:gam thap|gam giuong|gam sofa|mong)/,
    productPattern: /(?:gam thap|gam giuong|gam sofa|sieu mong|do day)/,
  },
  {
    key: "thresholds",
    label: "vượt ngưỡng hoặc bậc cửa",
    queryPattern: /(?:bac cua|chenh nen|vuot nguong|nguong cua)/,
    productPattern: /(?:vuot nguong|bac cua|chenh nen|adaptlift)/,
  },
];

function toWords(value) {
  return normalizeText(value)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function parseMillionAmount(rawAmount) {
  const amount = Number(String(rawAmount || "").replace(",", "."));
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 1_000_000) : null;
}

function parseBudget(normalizedQuery) {
  const rangeMatch = normalizedQuery.match(
    /(?:tu|khoang|tam)?\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|m)\s*(?:den|toi|-)\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|m)/,
  );
  if (rangeMatch) {
    return {
      minPrice: parseMillionAmount(rangeMatch[1]),
      maxPrice: parseMillionAmount(rangeMatch[2]),
    };
  }

  const maxMatch = normalizedQuery.match(
    /(?:duoi|toi da|khong qua|max|it hon)\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|m)/,
  );
  if (maxMatch) {
    return {
      minPrice: null,
      maxPrice: parseMillionAmount(maxMatch[1]),
    };
  }

  const aroundMatch = normalizedQuery.match(
    /(?:tam|khoang|gan)\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|m)/,
  );
  if (aroundMatch) {
    const center = parseMillionAmount(aroundMatch[1]);
    return {
      minPrice: center ? Math.round(center * 0.8) : null,
      maxPrice: center ? Math.round(center * 1.2) : null,
    };
  }

  return { minPrice: null, maxPrice: null };
}

function parseArea(normalizedQuery) {
  const match = normalizedQuery.match(/(\d{2,4}(?:[.,]\d+)?)\s*(?:m2|m\^2|met vuong)/);
  return match ? Number(String(match[1]).replace(",", ".")) : null;
}

function resolveProductType(normalizedQuery) {
  if (/(?:phu kien|choi thay|gie lau|loi loc|tui bui|nuoc lau)/.test(normalizedQuery)) {
    return "ACCESSORY";
  }
  if (/(?:may hut|cam tay|flexi|dyad|h60)/.test(normalizedQuery)) {
    return "VACUUM";
  }
  if (/(?:robot|can ho|thu cung|cho meo|tham|toc|long|bac cua)/.test(normalizedQuery)) {
    return "ROBOT";
  }
  return "ALL";
}

function buildProductRecommendationProfile(query) {
  const normalizedQuery = normalizeText(query);
  const budget = parseBudget(normalizedQuery);

  return {
    query: String(query || "").trim(),
    normalizedQuery,
    keywords: toWords(query),
    productType: resolveProductType(normalizedQuery),
    areaSqm: parseArea(normalizedQuery),
    minPrice: budget.minPrice,
    maxPrice: budget.maxPrice,
    needs: NEEDS.filter((need) => need.queryPattern.test(normalizedQuery)).map((need) => need.key),
  };
}

function flattenStructuredValues(values, formatter) {
  return (Array.isArray(values) ? values : []).map(formatter).filter(Boolean).join(" ");
}

function formatStructuredValue(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    return [value.label || value.name, value.detail || value.value || value.description].filter(Boolean).join(" ");
  }
  return "";
}

function buildProductSearchText(product) {
  return normalizeText([
    product?.name,
    product?.slug,
    product?.sku,
    product?.shortDescription,
    product?.description,
    product?.category?.name,
    product?.category?.slug,
    flattenStructuredValues(product?.features, formatStructuredValue),
    flattenStructuredValues(product?.specifications, formatStructuredValue),
  ].filter(Boolean).join(" "));
}

function getProductArea(productText) {
  const matches = [...productText.matchAll(/(\d{2,4}(?:[.,]\d+)?)\s*m2/g)]
    .map((match) => Number(String(match[1]).replace(",", ".")))
    .filter(Number.isFinite);
  return matches.length ? Math.max(...matches) : null;
}

function getProductCategoryType(product) {
  const categorySlug = normalizeText(product?.category?.slug || product?.categorySlug);
  if (categorySlug === "phu-kien") return "ACCESSORY";
  if (categorySlug === "may-hut-bui") return "VACUUM";
  if (categorySlug === "robot-hut-bui") return "ROBOT";
  return "ALL";
}

function buildProductRecommendationUrl(product) {
  const productSlug = String(product?.slug || "").trim();
  const categorySlug = String(product?.category?.slug || product?.categorySlug || "").trim();
  if (!productSlug || !categorySlug) return null;
  return `/products/${CATEGORY_ROUTE_SLUGS[categorySlug] || categorySlug}/${productSlug}`;
}

function formatBudget(value) {
  return new Intl.NumberFormat("vi-VN").format(Number(value));
}

function buildRecommendation(product, profile) {
  const searchText = buildProductSearchText(product);
  const productType = getProductCategoryType(product);
  const price = Number(product?.priceOnline || product?.pricePos || 0);
  const reasons = [];
  let score = 0;

  if (profile.productType !== "ALL") {
    if (profile.productType === productType) {
      score += 10;
    } else {
      score -= 30;
    }
  }

  if (profile.maxPrice) {
    if (price > 0 && price <= profile.maxPrice) {
      score += 9;
      reasons.push(`Trong ngân sách tối đa ${formatBudget(profile.maxPrice)} ₫`);
    } else if (price > profile.maxPrice) {
      score -= 18;
    }
  }

  if (profile.minPrice && price > 0 && price < profile.minPrice) {
    score -= 3;
  }

  for (const need of NEEDS.filter((item) => profile.needs.includes(item.key))) {
    if (need.productPattern.test(searchText)) {
      score += 7;
      reasons.push(`Có tính năng phù hợp ${need.label}`);
    } else {
      score -= 1;
    }
  }

  if (profile.areaSqm) {
    const productArea = getProductArea(searchText);
    if (productArea && productArea >= profile.areaSqm) {
      score += 5;
      reasons.push(`Thông số diện tích phù hợp không gian khoảng ${formatBudget(profile.areaSqm)} m²`);
    } else if (productArea && productArea < profile.areaSqm) {
      score -= 4;
    }
  }

  const matchedKeywords = profile.keywords.filter((keyword) => searchText.includes(keyword));
  score += Math.min(8, matchedKeywords.length * 1.5);

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    shortDescription: product.shortDescription || product.description || null,
    priceOnline: product.priceOnline,
    pricePos: product.pricePos,
    warrantyMonths: product.warrantyMonths,
    thumbnail: product.thumbnail || product.images?.find((image) => image.isPrimary)?.imageUrl || null,
    category: product.category
      ? { id: product.category.id, name: product.category.name, slug: product.category.slug }
      : null,
    href: buildProductRecommendationUrl(product),
    recommendationScore: Math.round(score * 10) / 10,
    recommendationReasons: [...new Set(reasons)].slice(0, 4),
  };
}

function rankProductRecommendations(products, profile, options = {}) {
  const limit = Math.min(6, Math.max(1, Number(options.limit || 3)));
  return (Array.isArray(products) ? products : [])
    .map((product) => buildRecommendation(product, profile))
    .filter((product) => product.recommendationScore > -10)
    .sort(
      (left, right) =>
        right.recommendationScore - left.recommendationScore ||
        Number(left.priceOnline || 0) - Number(right.priceOnline || 0) ||
        String(left.name || "").localeCompare(String(right.name || ""), "vi"),
    )
    .slice(0, limit);
}

async function recommendProducts(query, options = {}) {
  const profile = buildProductRecommendationProfile(query);
  const products = await prisma.product.findMany({
    where: {
      status: "ACTIVE",
      displayStatus: "ACTIVE",
      deletedAt: null,
    },
    include: {
      category: true,
      images: {
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
        take: 1,
      },
    },
    take: 150,
  });

  return {
    profile,
    items: rankProductRecommendations(products, profile, options),
  };
}

export {
  buildProductRecommendationProfile,
  buildProductRecommendationUrl,
  rankProductRecommendations,
  recommendProducts,
};
