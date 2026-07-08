import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import prisma from "@/config/prisma.js";
import { uploadImage, uploadVideo } from "@/config/cloudinary.js";
import { ROLES } from "@/shared/constants/roles.js";
import { remember } from "@/shared/cache/memory-cache.js";
import { estimateShippingFee } from "@/shared/services/shipping.service.js";
import { calculateFee as calculateGhnFee } from "@/modules/shipping/service/ghn.service.js";
import { getGhnShopId } from "@/modules/shipping/service/shipping.service.js";
import { resolveAdministrativeAddressToGhn } from "@/modules/shipping/service/admin-address-mapper.service.js";
import { analyzeSupportMessageWithOpenAI } from "@/shared/services/openai.service.js";

const PUBLIC_CONTENT_CACHE_TTL_MS = 60_000;
const BRANCH_DISPLAY_OVERRIDES = {
  "q1@roborock.com": {
    name: "Chi Nhánh Bến Nghé",
    address: "123 Nguyễn Huệ, Phường Bến Nghé, Thành phố Hồ Chí Minh",
    city: "Thành phố Hồ Chí Minh",
    district: "Phường Bến Nghé",
  },
  "q7@roborock.com": {
    name: "Chi Nhánh Tân Hưng",
    address: "456 Nguyễn Thị Thập, Phường Tân Hưng, Thành phố Hồ Chí Minh",
    city: "Thành phố Hồ Chí Minh",
    district: "Phường Tân Hưng",
  },
};

function pagination(page, limit, total) {
  return {
    total,
    page: Number(page),
    limit: Number(limit),
    totalPages: Math.ceil(total / limit),
  };
}

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

function applyBranchDisplayOverride(branch) {
  const email = String(branch?.email || "").trim().toLowerCase();
  const override = BRANCH_DISPLAY_OVERRIDES[email];
  return override ? { ...branch, ...override } : branch;
}

function parseCartItems(value) {
  if (!value) return [];

  try {
    const parsedValue = typeof value === "string" ? JSON.parse(value) : value;
    if (!Array.isArray(parsedValue)) return [];

    return parsedValue
      .map((item) => ({
        productId: Number(item.productId),
        quantity: Math.max(1, Number(item.quantity) || 1),
      }))
      .filter((item) => Number.isInteger(item.productId) && item.productId > 0);
  } catch {
    return [];
  }
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function getDistrictNumber(value) {
  const match = normalizeText(value).match(
    /(?:quan|q|district)\s*\.?\s*(\d{1,2})(?:\D|$)/,
  );
  return match ? Number(match[1]) : null;
}

const HCMC_DISTRICT_CENTERS = new Map([
  [1, { latitude: 10.7756, longitude: 106.7009 }],
  [2, { latitude: 10.7873, longitude: 106.7498 }],
  [3, { latitude: 10.7844, longitude: 106.6844 }],
  [4, { latitude: 10.7578, longitude: 106.7013 }],
  [5, { latitude: 10.754, longitude: 106.6634 }],
  [6, { latitude: 10.7469, longitude: 106.6353 }],
  [7, { latitude: 10.734, longitude: 106.7216 }],
  [8, { latitude: 10.7241, longitude: 106.6286 }],
  [9, { latitude: 10.8428, longitude: 106.8287 }],
  [10, { latitude: 10.7746, longitude: 106.6674 }],
  [11, { latitude: 10.7659, longitude: 106.6506 }],
  [12, { latitude: 10.8672, longitude: 106.6413 }],
]);

function inferCoordinatesFromAddress(branches, normalizedLocationText) {
  const normalizedAddress = normalizeText(normalizedLocationText);
  if (!normalizedAddress) return null;

  const containsDistrictAlias = (districtNumber) =>
    new RegExp(`(?:^|[^a-z0-9])quan\\s+${districtNumber}(?:[^a-z0-9]|$)`).test(
      normalizedAddress,
    ) ||
    new RegExp(`(?:^|[^a-z0-9])q${districtNumber}(?:[^a-z0-9]|$)`).test(
      normalizedAddress,
    );

  if (
    containsDistrictAlias(7) ||
    ["tan hung", "nguyen thi thap"].some((keyword) =>
      normalizedAddress.includes(keyword),
    )
  ) {
    return { latitude: 10.738021, longitude: 106.713173 };
  }

  if (
    containsDistrictAlias(1) ||
    ["ben nghe", "nguyen hue"].some((keyword) =>
      normalizedAddress.includes(keyword),
    )
  ) {
    return { latitude: 10.773615, longitude: 106.703051 };
  }

  const addressDistrictNumber = getDistrictNumber(normalizedAddress);
  const districtCenter = HCMC_DISTRICT_CENTERS.get(addressDistrictNumber);
  if (districtCenter) return districtCenter;

  const matchedBranch = branches.find((branch) => {
    if (branch.latitude == null || branch.longitude == null) return false;

    const branchDistrict = normalizeText(branch.district);
    const branchDistrictNumber = getDistrictNumber(branchDistrict);
    if (
      addressDistrictNumber != null &&
      branchDistrictNumber === addressDistrictNumber
    )
      return true;

    return (
      branchDistrict.length >= 3 && normalizedAddress.includes(branchDistrict)
    );
  });

  return matchedBranch
    ? {
        latitude: Number(matchedBranch.latitude),
        longitude: Number(matchedBranch.longitude),
      }
    : null;
}

function toCoordinate(value) {
  if (value === "" || value === undefined || value === null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseOptionalDate(value, { endOfDay = false } = {}) {
  if (value == null || value === "") return null;

  const raw = String(value).trim();
  if (!raw) return null;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw {
      status: 400,
      code: "VALIDATION_ERROR",
      message: `Invalid date value: ${raw}`,
    };
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    if (endOfDay) {
      parsed.setUTCHours(23, 59, 59, 999);
    } else {
      parsed.setUTCHours(0, 0, 0, 0);
    }
  }

  return parsed;
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function haversineDistanceKm(from, to) {
  const earthRadiusKm = 6371;
  const latDelta = toRadians(to.latitude - from.latitude);
  const lngDelta = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const haversine =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(lngDelta / 2) ** 2;

  return 2 * earthRadiusKm * Math.asin(Math.sqrt(haversine));
}

function formatDistance(distanceKm) {
  if (!Number.isFinite(distanceKm)) return null;
  if (distanceKm < 1)
    return `${Math.max(100, Math.round((distanceKm * 1000) / 100) * 100)} m`;
  return `${distanceKm.toFixed(distanceKm >= 10 ? 0 : 1)} km`;
}

function getLocationMatchScore(branch, normalizedAddress) {
  if (!normalizedAddress) return 3;

  const branchDistrict = normalizeText(branch.district);
  const branchCity = normalizeText(branch.city);
  const address = normalizeText(normalizedAddress);

  const districtMatched = branchDistrict
    ? address.includes(branchDistrict)
    : false;
  const cityMatched = branchCity ? address.includes(branchCity) : false;

  if (districtMatched && cityMatched) return 0;
  if (districtMatched) return 1;
  if (cityMatched) return 2;
  return 3;
}

function sortBranchesForCustomer(
  branches,
  {
    address = "",
    districtName = "",
    wardName = "",
    latitude = null,
    longitude = null,
    requireInStock = false,
  } = {},
) {
  const normalizedLocationText = normalizeText(
    `${address} ${districtName} ${wardName}`,
  );
  const explicitCoordinates =
    Number.isFinite(latitude) && Number.isFinite(longitude)
      ? { latitude: Number(latitude), longitude: Number(longitude) }
      : null;
  const inferredCoordinates = explicitCoordinates
    ? null
    : inferCoordinatesFromAddress(branches, normalizedLocationText);
  const customerCoordinates = explicitCoordinates || inferredCoordinates;

  const scoredBranches = branches
    .filter((branch) => !requireInStock || branch.stockStatus === "IN_STOCK")
    .map((branch) => {
      const hasCoordinates =
        customerCoordinates &&
        branch.latitude != null &&
        branch.longitude != null;
      const distanceKm = hasCoordinates
        ? haversineDistanceKm(customerCoordinates, {
            latitude: Number(branch.latitude),
            longitude: Number(branch.longitude),
          })
        : null;
      const locationMatchScore = getLocationMatchScore(
        branch,
        normalizedLocationText,
      );
      const stockRank =
        branch.stockStatus === "IN_STOCK"
          ? 0
          : branch.stockStatus === "LOW_STOCK"
            ? 1
            : 2;
      return {
        ...branch,
        distanceKm,
        distance: formatDistance(distanceKm),
        locationMatchScore,
        stockRank,
      };
    });

  const sortedBranches = scoredBranches.sort((left, right) => {
    if (left.stockRank !== right.stockRank)
      return left.stockRank - right.stockRank;

    const leftHasDistance = Number.isFinite(left.distanceKm);
    const rightHasDistance = Number.isFinite(right.distanceKm);
    if (
      leftHasDistance &&
      rightHasDistance &&
      left.distanceKm !== right.distanceKm
    ) {
      return left.distanceKm - right.distanceKm;
    }
    if (leftHasDistance !== rightHasDistance) {
      return leftHasDistance ? -1 : 1;
    }

    if (left.locationMatchScore !== right.locationMatchScore) {
      return left.locationMatchScore - right.locationMatchScore;
    }

    if (Number(left.sortOrder || 0) !== Number(right.sortOrder || 0)) {
      return Number(left.sortOrder || 0) - Number(right.sortOrder || 0);
    }

    return String(left.name || "").localeCompare(String(right.name || ""));
  });

  console.log("Branch sorting for checkout", {
    address,
    districtName,
    wardName,
    latitude,
    longitude,
    inferredCoordinates,
    branches: sortedBranches.map((branch) => ({
      name: branch.name,
      stockStatus: branch.stockStatus,
      distanceKm: branch.distanceKm,
      locationMatchScore: branch.locationMatchScore,
    })),
  });

  return sortedBranches;
}

async function loadActiveBranchesWithStock(items, db = prisma) {
  const branches = await db.branch.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      address: true,
      city: true,
      district: true,
      phone: true,
      email: true,
      openingHours: true,
      mapEmbedUrl: true,
      latitude: true,
      longitude: true,
      storeType: true,
      status: true,
      sortOrder: true,
      images: {
        select: {
          imageUrl: true,
          alt: true,
          sortOrder: true,
        },
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  if (!items.length) {
    return branches.map((rawBranch) => {
      const branch = applyBranchDisplayOverride(rawBranch);
      const primaryImage = branch.images[0] || null;

      return {
        ...branch,
        imageUrl: primaryImage?.imageUrl || null,
        heroImageUrl: primaryImage?.imageUrl || null,
        thumbnailUrl: primaryImage?.imageUrl || null,
        imageAlt: primaryImage?.alt || branch.name,
        latitude: branch.latitude == null ? null : Number(branch.latitude),
        longitude: branch.longitude == null ? null : Number(branch.longitude),
        stockStatus: null,
        availableQuantity: 0,
        requestedQuantity: 0,
      };
    });
  }

  const branchIds = branches.map((branch) => Number(branch.id));
  const productIds = [...new Set(items.map((item) => Number(item.productId)))];
  const stockRows = await db.inventory.groupBy({
    by: ["productId", "warehouseId"],
    where: {
      productId: { in: productIds },
      warehouse: { branchId: { in: branchIds } },
    },
    _sum: { availableQuantity: true },
  });
  const branchInventoryRows = await db.warehouse.findMany({
    where: { branchId: { in: branchIds } },
    select: { id: true, branchId: true },
  });
  const warehouseToBranchId = new Map(
    branchInventoryRows.map((row) => [Number(row.id), Number(row.branchId)]),
  );
  const branchProductStock = new Map();

  stockRows.forEach((row) => {
    const branchId = warehouseToBranchId.get(Number(row.warehouseId));
    if (!branchId) return;

    const stockKey = `${branchId}:${Number(row.productId)}`;
    branchProductStock.set(
      stockKey,
      (branchProductStock.get(stockKey) || 0) +
        Number(row._sum.availableQuantity || 0),
    );
  });

  return branches.map((rawBranch) => {
    const branch = applyBranchDisplayOverride(rawBranch);
    const primaryImage = branch.images[0] || null;
    const requestedQuantity = items.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );
    const availableQuantity = items.reduce((sum, item) => {
      const available =
        branchProductStock.get(`${branch.id}:${item.productId}`) || 0;
      return sum + Math.min(available, item.quantity);
    }, 0);
    const isInStock = items.every(
      (item) =>
        (branchProductStock.get(`${branch.id}:${item.productId}`) || 0) >=
        item.quantity,
    );

    return {
      ...branch,
      imageUrl: primaryImage?.imageUrl || null,
      heroImageUrl: primaryImage?.imageUrl || null,
      thumbnailUrl: primaryImage?.imageUrl || null,
      imageAlt: primaryImage?.alt || branch.name,
      latitude: branch.latitude == null ? null : Number(branch.latitude),
      longitude: branch.longitude == null ? null : Number(branch.longitude),
      stockStatus: isInStock
        ? "IN_STOCK"
        : availableQuantity > 0
          ? "LOW_STOCK"
          : "OUT_OF_STOCK",
      availableQuantity,
      requestedQuantity,
    };
  });
}

async function resolveNearestBranchForOrder({ items, shipping, db = prisma }) {
  const branches = await loadActiveBranchesWithStock(items, db);
  console.log("Shipping received:", shipping);
  const mappedAddress =
    shipping?.districtId && shipping?.wardCode
      ? null
      : await resolveAdministrativeAddressToGhn({
          provinceCode: shipping?.provinceId,
          provinceName: shipping?.provinceName,
          wardCode: shipping?.wardCode,
          wardName: shipping?.wardName,
        }).catch(() => null);
  const sortedBranches = sortBranchesForCustomer(branches, {
    address: shipping?.address,
    districtName: shipping?.districtName || mappedAddress?.ghnDistrictName,
    wardName: shipping?.wardName || mappedAddress?.ghnWardName,
    latitude: toCoordinate(shipping?.latitude),
    longitude: toCoordinate(shipping?.longitude),
  });

  if (!sortedBranches.length) {
    throw {
      status: 400,
      code: "BRANCH_NOT_AVAILABLE",
      message: "Khong tim thay chi nhanh dang hoat dong de xu ly don hang nay",
    };
  }

  return sortedBranches[0];
}

async function resolveNearestBranchForCustomerTicket(customerId, db = prisma) {
  const customer = await db.user.findUnique({
    where: { id: Number(customerId) },
    select: {
      profiles: {
        select: { address: true, isDefault: true },
        orderBy: { isDefault: "desc" },
        take: 1,
      },
    },
  });

  const address = String(customer?.profiles?.[0]?.address || "").trim();
  if (!address) return null;

  try {
    return await resolveNearestBranchForOrder({
      items: [],
      shipping: { address },
      db,
    });
  } catch {
    return null;
  }
}

const REQUEST_TYPE_VALUES = new Set([
  "GENERAL",
  "ORDER_SUPPORT",
  "PRODUCT_FAULT",
  "WARRANTY",
  "FEEDBACK",
]);

const SUPPORT_INTENT_RULES = [
  { type: "WARRANTY", keywords: ["bao hanh", "warranty", "yeu cau bao hanh"] },
  { type: "PRODUCT_FAULT", keywords: ["bao loi", "loi", "hong", "khong hoat dong", "khong chay", "khong sac"] },
  { type: "ORDER_SUPPORT", keywords: ["don hang", "giao hang", "ship", "thanh toan", "huy don", "chua nhan"] },
  { type: "FEEDBACK", keywords: ["gop y", "phan hoi", "danh gia", "feedback"] },
];

function inferSupportIntent(message) {
  const normalizedMessage = normalizeText(message);
  let bestType = "GENERAL";
  let bestScore = 0;

  SUPPORT_INTENT_RULES.forEach((rule) => {
    const score = rule.keywords.reduce(
      (total, keyword) => total + (normalizedMessage.includes(keyword) ? 1 : 0),
      0,
    );
    if (score > bestScore) {
      bestType = rule.type;
      bestScore = score;
    }
  });

  return bestType;
}

function normalizeAssistantIntent(value) {
  const normalizedValue = String(value || "").trim().toUpperCase();
  return REQUEST_TYPE_VALUES.has(normalizedValue) ? normalizedValue : null;
}

function deriveTargetDepartment(type, { orderId = null, productId = null } = {}) {
  if (type === "PRODUCT_FAULT") return ROLES.TECHNICAL_STAFF;
  if (type === "WARRANTY" && orderId && productId) return ROLES.TECHNICAL_STAFF;
  return ROLES.CUSTOMER_SERVICE_STAFF;
}

function buildAssistantSubject({ type, matchedProduct, matchedOrder, message }) {
  const shortMessage = String(message || "").trim().replace(/\s+/g, " ");
  const shortSnippet = shortMessage.length > 90 ? `${shortMessage.slice(0, 87)}...` : shortMessage;
  const productName = matchedProduct?.name || "sản phẩm";

  switch (type) {
    case "WARRANTY":
      return `Yêu cầu bảo hành ${productName}`;
    case "PRODUCT_FAULT":
      return `Báo lỗi ${productName}`;
    case "ORDER_SUPPORT":
      return matchedOrder?.code ? `Hỗ trợ đơn hàng ${matchedOrder.code}` : "Hỗ trợ đơn hàng";
    case "FEEDBACK":
      return "Góp ý dịch vụ";
    default:
      return shortSnippet || "Yêu cầu hỗ trợ khách hàng";
  }
}

function scoreProductMatch(product, normalizedMessage) {
  const productName = normalizeText(product?.name);
  const productSku = normalizeText(product?.sku);
  let score = 0;

  if (productSku && normalizedMessage.includes(productSku)) score += 5;
  if (productName && normalizedMessage.includes(productName)) score += 4;

  productName
    .split(/\s+/)
    .filter((token) => token.length >= 4)
    .forEach((token) => {
      if (normalizedMessage.includes(token)) score += 1;
    });

  return score;
}

function extractOrderCodeCandidates(message) {
  return [...String(message || "").matchAll(/RBV-[A-Z0-9-]+/gi)].map((match) =>
    String(match[0] || "").toUpperCase(),
  );
}

function chooseBestOrderMatch(orders, message, hints = {}) {
  const normalizedMessage = normalizeText(message);
  const orderCodes = [
    ...new Set([
      ...extractOrderCodeCandidates(message),
      ...[]
        .concat(hints?.mentionedOrderCode || [])
        .filter(Boolean)
        .map((item) => String(item).trim().toUpperCase()),
    ]),
  ];
  const normalizedProductHints = []
    .concat(hints?.mentionedProductHints || [])
    .map((item) => normalizeText(item))
    .filter(Boolean);

  const ranked = orders
    .map((order) => {
      let score = 0;
      let matchedProduct = null;
      let matchedProductScore = 0;

      if (orderCodes.includes(String(order.code || "").toUpperCase())) {
        score += 8;
      }

      if (normalizedMessage.includes(String(order.code || "").toLowerCase())) {
        score += 6;
      }

      (order.items || []).forEach((item) => {
        const productScore = scoreProductMatch(
          item.product || {},
          normalizedMessage,
        );
        const hintedScore = normalizedProductHints.reduce((total, hint) => {
          const productName = normalizeText(item.product?.name);
          const productSku = normalizeText(item.product?.sku);

          if (
            (productName && hint.includes(productName)) ||
            (productSku && hint.includes(productSku))
          ) {
            return total + 4;
          }

          return total;
        }, 0);
        const totalProductScore = productScore + hintedScore;

        if (totalProductScore > matchedProductScore) {
          matchedProductScore = totalProductScore;
          matchedProduct = item.product || null;
        }
      });

      score += matchedProductScore;

      return {
        order,
        score,
        matchedProduct,
      };
    })
    .sort((left, right) => right.score - left.score);

  const best = ranked[0];
  if (!best || best.score <= 0) {
    return { matchedOrder: null, matchedProduct: null };
  }

  return {
    matchedOrder: best.order,
    matchedProduct: best.matchedProduct,
  };
}

async function listCustomerOrdersForAssistant(customerId, db = prisma) {
  return db.order.findMany({
    where: { customerId: Number(customerId) },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: {
      id: true,
      code: true,
      status: true,
      createdAt: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
      items: {
        select: {
          productId: true,
          quantity: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
            },
          },
        },
      },
    },
  });
}

function buildAssistantReply({
  type,
  matchedOrder,
  matchedProduct,
  targetDepartment,
  eligibleForTechnical,
  customerSummary,
}) {
  const parts = [];

  if (customerSummary) {
    parts.push(customerSummary);
  }

  if (matchedOrder) {
    parts.push(`Tôi đã tìm thấy đơn phù hợp ${matchedOrder.code || `#${matchedOrder.id}`}.`);
  } else {
    parts.push("Tôi chưa tìm được đơn hàng khớp hoàn toàn từ mô tả của bạn.");
  }

  if (matchedProduct) {
    parts.push(`Sản phẩm liên quan có khả năng là ${matchedProduct.name}${matchedProduct.sku ? ` (${matchedProduct.sku})` : ""}.`);
  }

  if (["PRODUCT_FAULT", "WARRANTY"].includes(type)) {
    if (eligibleForTechnical && matchedOrder && matchedProduct) {
      parts.push("Trường hợp này có thể chuyển thẳng cho kỹ thuật xử lý.");
    } else {
      parts.push("Tôi sẽ để service tiếp nhận trước để kiểm tra thêm thông tin đơn hoặc sản phẩm.");
    }
  } else if (targetDepartment === ROLES.CUSTOMER_SERVICE_STAFF) {
    parts.push("Trường hợp này phù hợp để service tiếp nhận.");
  }

  return parts.join(" ");
}

async function analyzeSupportAssistant(customerId, payload) {
  const message = String(payload.message || "").trim();
  const orders = await listCustomerOrdersForAssistant(customerId);
  let aiAnalysis = null;

  try {
    aiAnalysis = await analyzeSupportMessageWithOpenAI({
      message,
      orders,
    });
  } catch (error) {
    console.error("OpenAI support assistant fallback:", error?.message || error);
  }

  const inferredType =
    normalizeAssistantIntent(aiAnalysis?.intent) || inferSupportIntent(message);
  const { matchedOrder, matchedProduct } = chooseBestOrderMatch(orders, message, {
    mentionedOrderCode: aiAnalysis?.mentionedOrderCode,
    mentionedProductHints: aiAnalysis?.mentionedProductHints,
  });
  const technicalEligibleStatuses = new Set([
    "SHIPPING",
    "DELIVERED",
    "COMPLETED",
    "RECEIVED",
  ]);
  const isTechnicalIntent = ["PRODUCT_FAULT", "WARRANTY"].includes(inferredType);
  const eligibleForTechnical =
    !!matchedOrder &&
    !!matchedProduct &&
    technicalEligibleStatuses.has(String(matchedOrder.status || "").toUpperCase());

  const draftType =
    isTechnicalIntent && !eligibleForTechnical ? "ORDER_SUPPORT" : inferredType;
  const draftOrderId = matchedOrder?.id ? Number(matchedOrder.id) : null;
  const draftProductId =
    draftType === "PRODUCT_FAULT" || draftType === "WARRANTY"
      ? matchedProduct?.id
        ? Number(matchedProduct.id)
        : null
      : null;
  const branchId = matchedOrder?.branchId ? Number(matchedOrder.branchId) : null;
  const subject = buildAssistantSubject({
    type: draftType,
    matchedProduct,
    matchedOrder,
    message,
  });
  const targetDepartment = deriveTargetDepartment(draftType, {
    orderId: draftOrderId,
    productId: draftProductId,
  });
  const fallbackConfidence = matchedOrder && matchedProduct
    ? 0.94
    : matchedOrder
      ? 0.84
      : inferredType !== "GENERAL"
        ? 0.72
        : 0.58;
  const aiConfidence = Number(aiAnalysis?.confidence);
  const confidence =
    Number.isFinite(aiConfidence) && aiConfidence >= 0 && aiConfidence <= 1
      ? Math.max(
          fallbackConfidence,
          Math.min(0.98, Math.round(aiConfidence * 100) / 100),
        )
      : fallbackConfidence;

  return {
    reply: buildAssistantReply({
      type: draftType,
      matchedOrder,
      matchedProduct,
      targetDepartment,
      eligibleForTechnical,
      customerSummary: aiAnalysis?.customerSummary,
    }),
    intent: inferredType,
    confidence,
    targetDepartment,
    analysisSource: aiAnalysis ? "openai+db" : "rules+db",
    verification: {
      matchedOrder: matchedOrder
        ? {
            id: matchedOrder.id,
            code: matchedOrder.code,
            status: matchedOrder.status,
            branchId: matchedOrder.branch?.id || matchedOrder.branchId || null,
            branchName: matchedOrder.branch?.name || null,
          }
        : null,
      matchedProduct: matchedProduct
        ? {
            id: matchedProduct.id,
            name: matchedProduct.name,
            sku: matchedProduct.sku,
          }
        : null,
      eligibleForTechnical,
      aiReason: aiAnalysis?.reason || null,
    },
    suggestedTicket: {
      type: draftType,
      subject,
      message,
      orderId: draftOrderId,
      productId: draftProductId,
      branchId,
    },
  };
}

async function getBranchStockSummary(branchId, items, db = prisma) {
  if (!items.length) return null;

  const stockRows = await db.inventory.groupBy({
    by: ["productId"],
    where: {
      warehouse: { branchId: Number(branchId) },
      productId: { in: items.map((item) => item.productId) },
    },
    _sum: { availableQuantity: true },
  });
  const stockByProduct = new Map(
    stockRows.map((row) => [row.productId, row._sum.availableQuantity || 0]),
  );
  const availableQuantity = items.reduce(
    (sum, item) =>
      sum + Math.min(stockByProduct.get(item.productId) || 0, item.quantity),
    0,
  );
  const requestedQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const isInStock = items.every(
    (item) => (stockByProduct.get(item.productId) || 0) >= item.quantity,
  );

  return {
    stockStatus: isInStock
      ? "IN_STOCK"
      : availableQuantity > 0
        ? "LOW_STOCK"
        : "OUT_OF_STOCK",
    availableQuantity,
    requestedQuantity,
  };
}

async function listProducts(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const cacheKey = `client:products:${JSON.stringify({
    ...query,
    page,
    limit,
  })}`;
  const { items, total } = await remember(
    cacheKey,
    () =>
      repo.findProducts({
        ...query,
        view: query.view || "catalog",
        includeInactive: false,
        skip: (page - 1) * limit,
        take: limit,
      }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );

  return { items, pagination: pagination(page, limit, total) };
}

async function listCategories(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 50);
  const cacheKey = `client:categories:${JSON.stringify({
    ...query,
    page,
    limit,
  })}`;
  const { items, total } = await remember(
    cacheKey,
    () =>
      repo.findCategories({
        ...query,
        status: "PUBLISHED",
        skip: (page - 1) * limit,
        take: limit,
        sortBy: "sortOrder",
        sortOrder: "asc",
      }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );

  return { items, pagination: pagination(page, limit, total) };
}

async function listBranches(query = {}) {
  console.log("Checkout branch query", query);
  const cacheKey = `client:branches:${JSON.stringify({
    items: query.items || "",
    address: query.address || "",
    latitude: query.latitude || "",
    longitude: query.longitude || "",
    provinceId: query.provinceId || "",
    provinceName: query.provinceName || "",
    districtId: query.districtId || "",
    wardCode: query.wardCode || "",
    districtName: query.districtName || "",
    wardName: query.wardName || "",
  })}`;

  const computeBranches = async () => {
      const cartItems = parseCartItems(query.items);
      const branches = await loadActiveBranchesWithStock(cartItems);
      const districtId = Number(query.districtId);
      const wardCode = String(query.wardCode || "").trim();
      const mappedAddress =
        Number.isInteger(districtId) && districtId > 0 && wardCode
          ? { toDistrictId: districtId, toWardCode: wardCode }
          : await resolveAdministrativeAddressToGhn({
              provinceCode: query.provinceId,
              provinceName: query.provinceName,
              wardCode,
              wardName: query.wardName,
            }).catch(() => null);
      const sortedBranches = sortBranchesForCustomer(branches, {
        address: query.address,
        districtName: query.districtName || mappedAddress?.ghnDistrictName,
        wardName: query.wardName || mappedAddress?.ghnWardName,
        latitude: toCoordinate(query.latitude),
        longitude: toCoordinate(query.longitude),
      });
      const productIds = [...new Set(cartItems.map((item) => item.productId))];
      const products = productIds.length
        ? await prisma.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, weight: true, priceOnline: true },
          })
        : [];
      const productsById = new Map(
        products.map((product) => [Number(product.id), product]),
      );
      const calculatedWeight = cartItems.reduce((total, item) => {
        const weight = Number(productsById.get(item.productId)?.weight || 0);
        return total + (Number.isFinite(weight) ? weight * item.quantity : 0);
      }, 0);
      const insuranceValue = cartItems.reduce((total, item) => {
        const price = Number(
          productsById.get(item.productId)?.priceOnline || 0,
        );
        return total + (Number.isFinite(price) ? price * item.quantity : 0);
      }, 0);
      const parcel = {
        serviceTypeId: 2,
        weight: calculatedWeight > 0 ? Math.ceil(calculatedWeight) : 3000,
        length: 30,
        width: 30,
        height: 30,
        insuranceValue: Math.max(0, Math.round(insuranceValue)),
      };

      return Promise.all(
        sortedBranches.map(async (branch, index) => {
          const localFee = estimateShippingFee({
            branch,
            destination: { address: query.address },
          });
          const isRecommended = index === 0;
          const isGhnCandidate =
            isRecommended || branch.stockStatus === "IN_STOCK";

          if (!isGhnCandidate) {
            return { ...branch, isRecommended, estimatedShippingFee: localFee };
          }

          if (!mappedAddress) {
            console.warn("GHN fee failed, fallback to local estimate", {
              address: query.address || "",
              branchName: branch.name,
              branchEmail: branch.email,
              mappedDistrict: null,
              mappedWard: null,
              reason: "Checkout address could not be mapped to GHN",
            });
            return { ...branch, isRecommended, estimatedShippingFee: localFee };
          }

          let shopId = null;
          try {
            shopId = getGhnShopId(branch);
            const result = await calculateGhnFee(shopId, {
              ...mappedAddress,
              ...parcel,
            });
            console.debug("GHN checkout fee", {
              address: query.address || "",
              branchName: branch.name,
              branchEmail: branch.email,
              shopId,
              mappedDistrict: mappedAddress.toDistrictId,
              mappedWard: mappedAddress.toWardCode,
              fee: result.fee,
            });
            return {
              ...branch,
              isRecommended,
              estimatedShippingFee: Number(result.fee),
            };
          } catch (error) {
            console.warn("GHN fee failed, fallback to local estimate", {
              address: query.address || "",
              branchName: branch.name,
              branchEmail: branch.email,
              shopId,
              mappedDistrict: mappedAddress?.toDistrictId || null,
              mappedWard: mappedAddress?.toWardCode || null,
              reason: error?.message || String(error),
            });
            return { ...branch, isRecommended, estimatedShippingFee: localFee };
          }
        }),
      );
  };

  if (process.env.NODE_ENV !== "production") {
    return computeBranches();
  }

  return remember(cacheKey, computeBranches, 30_000);
}

async function findServiceStaffRecipients(tx, branchId) {
  const branchScopedStaff = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
      branchStaffs: { some: { branchId: Number(branchId) } },
    },
    select: { id: true },
  });

  if (branchScopedStaff.length) return branchScopedStaff;

  return tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
    },
    select: { id: true },
  });
}

async function notifyServiceStaffForOnlineOrder(tx, order) {
  const recipients = await findServiceStaffRecipients(tx, order.branchId);
  if (!recipients.length) return;

  await tx.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      title: `Đơn online mới #${order.id}`,
      message: [
        `${order.customer?.fullName || order.customer?.email || "Khách hàng"} vừa tạo đơn online`,
        `Chi nhánh: ${order.branch?.name || "Chưa xác định"}`,
        `Tổng tiền: ${new Intl.NumberFormat("vi-VN").format(toNumber(order.totalAmount))} đ`,
      ].join(" • "),
    })),
  });
}

async function findTechnicalStaffRecipients(tx, branchId) {
  const branchScopedStaff = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.TECHNICAL_STAFF },
      branchStaffs: { some: { branchId: Number(branchId) } },
    },
    select: { id: true },
  });

  if (branchScopedStaff.length) return branchScopedStaff;

  return tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.TECHNICAL_STAFF },
    },
    select: { id: true },
  });
}

function generateOrderCode(id, createdAt = new Date()) {
  const baseDate = createdAt instanceof Date ? createdAt : new Date(createdAt);
  const datePart = [
    baseDate.getFullYear(),
    String(baseDate.getMonth() + 1).padStart(2, "0"),
    String(baseDate.getDate()).padStart(2, "0"),
  ].join("");
  const raw = `${id}-${baseDate.toISOString()}`;
  let hash = 0;
  for (let index = 0; index < raw.length; index += 1) {
    hash = (hash * 33 + raw.charCodeAt(index)) % 2176782336;
  }
  const suffix = hash.toString(36).toUpperCase().padStart(6, "0").slice(-6);
  return `RBV-${datePart}-${suffix}`;
}

async function createOnlineOrder(customerId, payload) {
  return prisma.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: {
        id: { in: payload.items.map((item) => Number(item.productId)) },
        status: "ACTIVE",
        displayStatus: "ACTIVE",
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        sku: true,
        priceOnline: true,
        weight: true,
      },
    });
    const productMap = new Map(
      products.map((product) => [product.id, product]),
    );

    if (productMap.size !== payload.items.length) {
      throw {
        status: 400,
        code: "PRODUCT_NOT_AVAILABLE",
        message: "Some products are not available",
      };
    }

    const orderItems = payload.items.map((item) => {
      const product = productMap.get(Number(item.productId));
      return {
        productId: Number(item.productId),
        quantity: Number(item.quantity),
        price: toNumber(product.priceOnline),
      };
    });

    const selectedBranch = await resolveNearestBranchForOrder({
      items: orderItems,
      shipping: payload.shipping,
      db: tx,
    });

    const subtotal = orderItems.reduce(
      (sum, item) => sum + item.quantity * item.price,
      0,
    );
    let shippingFee = estimateShippingFee({
      branch: selectedBranch,
      destination: payload.shipping,
    });
    const resolvedShippingAddress =
      payload.shipping.districtId && payload.shipping.wardCode
        ? {
            toDistrictId: payload.shipping.districtId,
            toWardCode: payload.shipping.wardCode,
          }
        : await resolveAdministrativeAddressToGhn({
            provinceCode: payload.shipping.provinceId,
            provinceName: payload.shipping.provinceName,
            wardCode: payload.shipping.wardCode,
            wardName: payload.shipping.wardName,
          }).catch(() => null);

    if (resolvedShippingAddress) {
      try {
        const weight = orderItems.reduce((sum, item) => {
          const productWeight = Number(
            productMap.get(item.productId)?.weight || 0,
          );
          return (
            sum +
            (Number.isFinite(productWeight) ? productWeight * item.quantity : 0)
          );
        }, 0);
        const feeResult = await calculateGhnFee(getGhnShopId(selectedBranch), {
          ...resolvedShippingAddress,
          serviceTypeId: 2,
          insuranceValue: Math.max(0, Math.round(subtotal)),
          weight: weight > 0 ? Math.ceil(weight) : 3000,
          length: 30,
          width: 30,
          height: 30,
        });
        shippingFee = Number(feeResult.fee);
      } catch (error) {
        console.warn("GHN order fee failed, fallback to local estimate", {
          branchEmail: selectedBranch.email,
          reason: error?.message || String(error),
        });
      }
    }
    const totalAmount = subtotal + shippingFee;
    const shippingAddress = [
      payload.shipping.name,
      payload.shipping.phone,
      payload.shipping.email,
      payload.shipping.address,
    ]
      .filter(Boolean)
      .join(" | ");

    const temporaryOrderCode = `TMP-${customerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const createdOrder = await tx.order.create({
      data: {
        customerId: Number(customerId),
        code: temporaryOrderCode,
        branchId: Number(selectedBranch.id),
        shippingAddress,
        paymentMethod: "COD",
        status: "PENDING_CONFIRMATION",
        totalAmount,
        shippingFee,
        note: payload.note || null,
        items: { create: orderItems },
        payments: {
          create: {
            method: "COD",
            amount: totalAmount,
            status: "PENDING",
          },
        },
      },
      select: { id: true, createdAt: true },
    });
    const orderCode = generateOrderCode(
      createdOrder.id,
      createdOrder.createdAt,
    );

    const order = await tx.order.update({
      where: { id: createdOrder.id },
      data: { code: orderCode },
      select: {
        id: true,
        code: true,
        branchId: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingProvider: true,
        shippingOrderCode: true,
        trackingUrl: true,
        shippingAddress: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            product: { select: { id: true, name: true, sku: true } },
          },
        },
        payments: {
          select: { id: true, method: true, amount: true, status: true },
        },
      },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        oldStatus: null,
        newStatus: "PENDING_CONFIRMATION",
        changedBy: Number(customerId),
      },
    });

    await notifyServiceStaffForOnlineOrder(tx, order);

    return {
      ...order,
      totalAmount: toNumber(order.totalAmount),
      shippingFee: toNumber(order.shippingFee),
      items: order.items.map((item) => ({
        ...item,
        price: toNumber(item.price),
      })),
      payments: order.payments.map((payment) => ({
        ...payment,
        amount: toNumber(payment.amount),
      })),
    };
  });
}

async function getOnlineOrder(customerId, orderId) {
  const order = await prisma.order.findFirst({
    where: {
      id: Number(orderId),
      customerId: Number(customerId),
    },
    select: {
      id: true,
      code: true,
      status: true,
      paymentMethod: true,
      totalAmount: true,
      shippingFee: true,
      shippingProvider: true,
      shippingOrderCode: true,
      trackingUrl: true,
      shippingAddress: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      payments: {
        select: { id: true, method: true, amount: true, status: true },
      },
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              thumbnail: true,
              images: {
                where: { deletedAt: null },
                orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                take: 1,
                select: { imageUrl: true },
              },
            },
          },
        },
      },
    },
  });

  if (!order) {
    throw { status: 404, code: "ORDER_NOT_FOUND", message: "Order not found" };
  }

  return {
    ...order,
    totalAmount: toNumber(order.totalAmount),
    shippingFee: toNumber(order.shippingFee),
    items: order.items.map((item) => ({
      ...item,
      price: toNumber(item.price),
    })),
    payments: order.payments.map((payment) => ({
      ...payment,
      amount: toNumber(payment.amount),
    })),
  };
}

async function listNotifications(customerId, query = {}) {
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));

  return prisma.notification.findMany({
    where: {
      userId: Number(customerId),
      ...(query.unreadOnly === true || query.unreadOnly === "true"
        ? { isRead: false }
        : {}),
    },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

async function markNotificationRead(customerId, id) {
  const notification = await prisma.notification.findFirst({
    where: {
      id: Number(id),
      userId: Number(customerId),
    },
    select: { id: true },
  });

  if (!notification) {
    throw {
      status: 404,
      code: "NOTIFICATION_NOT_FOUND",
      message: "Notification not found",
    };
  }

  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: true },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      createdAt: true,
    },
  });
}

async function createCustomerTicket(customerId, payload) {
  return prisma.$transaction(async (tx) => {
    const isTechnicalTicket = ["PRODUCT_FAULT", "WARRANTY"].includes(
      String(payload.type || "").toUpperCase(),
    );

    if (isTechnicalTicket && !payload.orderId) {
      throw {
        status: 400,
        code: "ORDER_REQUIRED",
        message: "Vui lòng chọn đơn hàng đã mua để tạo báo lỗi hoặc yêu cầu bảo hành.",
      };
    }

    if (isTechnicalTicket && !payload.productId) {
      throw {
        status: 400,
        code: "PRODUCT_REQUIRED",
        message: "Vui lòng chọn sản phẩm cần báo lỗi hoặc yêu cầu bảo hành.",
      };
    }

    let branchId = payload.branchId ? Number(payload.branchId) : null;
    let linkedOrder = null;
    let linkedProduct = null;

    if (payload.orderId) {
      linkedOrder = await tx.order.findFirst({
        where: {
          id: Number(payload.orderId),
          customerId: Number(customerId),
        },
        select: {
          id: true,
          code: true,
          branchId: true,
          status: true,
          items: {
            select: {
              productId: true,
              product: { select: { id: true, name: true, sku: true } },
            },
          },
        },
      });

      if (!linkedOrder) {
        throw {
          status: 404,
          code: "ORDER_NOT_FOUND",
          message: "Order not found",
        };
      }
      branchId = linkedOrder.branchId;

      if (
        isTechnicalTicket &&
        !["SHIPPING", "DELIVERED", "COMPLETED", "RECEIVED"].includes(
          String(linkedOrder.status || "").toUpperCase(),
        )
      ) {
        throw {
          status: 400,
          code: "ORDER_NOT_DELIVERED",
          message: "Chỉ có thể báo lỗi hoặc yêu cầu bảo hành sau khi đơn hàng đã giao thành công.",
        };
      }
    }

    const shouldInferNearestBranch =
      !branchId &&
      !linkedOrder &&
      !payload.orderId &&
      !payload.productId &&
      !isTechnicalTicket;

    if (shouldInferNearestBranch) {
      const nearestBranch = await resolveNearestBranchForCustomerTicket(
        customerId,
        tx,
      );
      branchId = nearestBranch?.id ? Number(nearestBranch.id) : null;
    }

    if (linkedOrder && payload.productId) {
      const purchasedProduct = linkedOrder.items.find(
        (item) => Number(item.productId) === Number(payload.productId),
      );
      if (!purchasedProduct) {
        throw {
          status: 400,
          code: "PRODUCT_NOT_IN_ORDER",
          message: "Selected product does not belong to this order",
        };
      }
      linkedProduct = purchasedProduct.product;
    } else if (payload.productId) {
      linkedProduct = await tx.product.findUnique({
        where: { id: Number(payload.productId) },
        select: { id: true, name: true, sku: true },
      });
      if (!linkedProduct) {
        throw {
          status: 404,
          code: "PRODUCT_NOT_FOUND",
          message: "Product not found",
        };
      }
    }

    const initialStatus = isTechnicalTicket ? "ESCALATED_TO_TECH" : "OPEN";

    const ticket = await tx.customerTicket.create({
      data: {
        customerId: Number(customerId),
        branchId,
        orderId: payload.orderId ? Number(payload.orderId) : null,
        productId: payload.productId ? Number(payload.productId) : null,
        type: payload.type,
        status: initialStatus,
        subject: payload.subject,
        message: payload.message,
      },
      select: {
        id: true,
        type: true,
        status: true,
        subject: true,
        message: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        product: { select: { id: true, name: true, sku: true } },
        order: { select: { id: true, code: true } },
      },
    });

    const technicalRecipients = isTechnicalTicket
      ? await findTechnicalStaffRecipients(tx, branchId)
      : [];
    const serviceRecipients =
      !isTechnicalTicket || String(payload.type || "").toUpperCase() === "WARRANTY"
        ? await findServiceStaffRecipients(tx, branchId)
        : [];
    const recipients = [...technicalRecipients, ...serviceRecipients].filter(
      (recipient, index, array) =>
        array.findIndex((item) => Number(item.id) === Number(recipient.id)) === index,
    );

    if (recipients.length) {
      await tx.notification.createMany({
        data: recipients.map((recipient) => ({
          userId: recipient.id,
          title: isTechnicalTicket
            ? `Case kỹ thuật #${ticket.id}`
            : `Yêu cầu hỗ trợ #${ticket.id}`,
          message: isTechnicalTicket
            ? `${ticket.customer?.fullName || ticket.customer?.email || "Khách hàng"} báo lỗi ${ticket.product?.name || "sản phẩm"} từ đơn ${ticket.order?.code || `#${ticket.order?.id}`}: ${ticket.subject}`
            : `${ticket.customer?.fullName || ticket.customer?.email || "Khách hàng"} gửi yêu cầu ${ticket.type}: ${ticket.subject}`,
        })),
      });
    }

    return ticket;
  });
}

async function listCustomerTickets(customerId, query = {}) {
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));

  const tickets = await prisma.customerTicket.findMany({
    where: {
      customerId: Number(customerId),
    },
    select: {
      id: true,
      type: true,
      status: true,
      subject: true,
      message: true,
      createdAt: true,
      updatedAt: true,
      branch: { select: { id: true, name: true } },
      order: { select: { id: true, code: true } },
      product: { select: { id: true, name: true, sku: true } },
      assignedService: { select: { id: true, fullName: true } },
      assignedTech: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  if (!tickets.length) return tickets;

  const attachments = await prisma.mediaAsset.findMany({
    where: {
      OR: tickets.map((ticket) => ({
        sourceRefs: {
          path: ["ticketId"],
          equals: Number(ticket.id),
        },
      })),
    },
    select: {
      id: true,
      fileName: true,
      mediaType: true,
      mimeType: true,
      sizeBytes: true,
      cloudinaryUrl: true,
      publicPath: true,
      createdAt: true,
      sourceRefs: true,
    },
    orderBy: [{ createdAt: "desc" }],
  });

  const attachmentsByTicketId = new Map();
  attachments.forEach((attachment) => {
    const ticketId = Number(attachment?.sourceRefs?.ticketId);
    if (!Number.isFinite(ticketId)) return;

    const current = attachmentsByTicketId.get(ticketId) || [];
    current.push({
      id: attachment.id,
      fileName: attachment.fileName,
      mediaType: attachment.mediaType,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      cloudinaryUrl: attachment.cloudinaryUrl,
      publicPath: attachment.publicPath,
      createdAt: attachment.createdAt,
    });
    attachmentsByTicketId.set(ticketId, current);
  });

  return tickets.map((ticket) => ({
    ...ticket,
    attachments: attachmentsByTicketId.get(Number(ticket.id)) || [],
  }));
}

async function findScopedCustomerTicket(customerId, ticketId, db = prisma) {
  const ticket = await db.customerTicket.findFirst({
    where: {
      id: Number(ticketId),
      customerId: Number(customerId),
    },
    select: {
      id: true,
      customerId: true,
      branchId: true,
      orderId: true,
      productId: true,
      type: true,
      status: true,
      subject: true,
    },
  });

  if (!ticket) {
    throw {
      status: 404,
      code: "TICKET_NOT_FOUND",
      message: "Customer ticket not found",
    };
  }

  return ticket;
}

async function listCustomerTicketAttachments(customerId, ticketId) {
  const ticket = await findScopedCustomerTicket(customerId, ticketId);
  return prisma.mediaAsset.findMany({
    where: {
      sourceRefs: {
        path: ["ticketId"],
        equals: Number(ticket.id),
      },
    },
    select: {
      id: true,
      fileName: true,
      mediaType: true,
      mimeType: true,
      sizeBytes: true,
      cloudinaryUrl: true,
      publicPath: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
}

async function uploadCustomerTicketAttachments(customerId, ticketId, files = []) {
  const ticket = await findScopedCustomerTicket(customerId, ticketId);
  const normalizedFiles = Array.isArray(files) ? files.slice(0, 5) : [];

  if (!normalizedFiles.length) {
    throw {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "At least one attachment is required",
    };
  }

  const uploadedAssets = [];
  for (const file of normalizedFiles) {
    const isVideo = file.mimetype?.startsWith("video/");
    const cloudinaryUrl = isVideo
      ? await uploadVideo(file.buffer, "roborock/customer-ticket-attachments")
      : await uploadImage(file.buffer, "roborock/customer-ticket-attachments");

    const created = await prisma.mediaAsset.create({
      data: {
        publicPath: cloudinaryUrl,
        localPath: null,
        fileName: file.originalname,
        mediaType: isVideo ? "VIDEO" : "IMAGE",
        mimeType: file.mimetype,
        sizeBytes: file.size,
        cloudinaryUrl,
        sourceRefs: {
          ticketId: Number(ticket.id),
          customerId: Number(customerId),
          branchId: ticket.branchId ? Number(ticket.branchId) : null,
          orderId: ticket.orderId ? Number(ticket.orderId) : null,
          productId: ticket.productId ? Number(ticket.productId) : null,
          ticketType: ticket.type,
        },
      },
      select: {
        id: true,
        fileName: true,
        mediaType: true,
        mimeType: true,
        sizeBytes: true,
        cloudinaryUrl: true,
        publicPath: true,
        createdAt: true,
      },
    });

    uploadedAssets.push(created);
  }

  return uploadedAssets;
}

async function getCategoryBySlug(slug) {
  const category = await remember(
    `client:category:${slug}`,
    () => repo.findCategoryBySlug(slug, true),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
  if (!category)
    throw {
      status: 404,
      code: "CATEGORY_NOT_FOUND",
      message: "Category not found",
    };
  return category;
}

async function getProductBySlug(slug) {
  const product = await remember(
    `client:product:${slug}`,
    () => repo.findProductBySlug(slug),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
  if (!product)
    throw {
      status: 404,
      code: "PRODUCT_NOT_FOUND",
      message: "Product not found",
    };
  return product;
}

async function listBanners(query) {
  return remember(
    `client:banners:${query.page || ""}`,
    () => repo.findActiveBanners({ pageKey: query.page }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
}

async function listVideos(query) {
  return remember(
    `client:videos:${JSON.stringify(query || {})}`,
    () => repo.findActiveVideos(query),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
}

async function listPageSections(query) {
  const sections = await remember(
    `client:page-sections:${JSON.stringify(query || {})}`,
    () => repo.findPageSections({ ...query, status: "ACTIVE" }),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
  return sections.map(formatPageSection);
}

async function getPageSection(key) {
  const section = await remember(
    `client:page-section:${key}`,
    () => repo.findPageSectionByKey(key, true),
    PUBLIC_CONTENT_CACHE_TTL_MS,
  );
  if (!section)
    throw {
      status: 404,
      code: "PAGE_SECTION_NOT_FOUND",
      message: "Page section not found",
    };
  return formatPageSection(section);
}

function formatPageSection(section) {
  const mediaByRole = Object.fromEntries(
    section.media.map((item) => [item.role, item]),
  );
  return {
    id: section.id,
    key: `${section.page.key}.${section.sectionKey}`,
    pageKey: section.page.key,
    sectionKey: section.sectionKey,
    eyebrow: section.eyebrow,
    title: section.title,
    subtitle: section.subtitle,
    description: section.description,
    ctaLabel: section.ctaLabel,
    ctaHref: section.ctaHref,
    imageUrl: mediaByRole.image?.url || null,
    videoUrl: mediaByRole.video?.url || null,
    posterUrl: mediaByRole.video?.posterUrl || null,
    sortOrder: section.sortOrder,
    items: section.items.filter((item) => item.isActive),
    media: section.media,
  };
}
async function listOnlineOrders(customerId, query = {}) {
  const page = Number(query.page || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));

  const where = {
    customerId: Number(customerId),
  };

  const statusFilters = {
    processing: ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING"],
    shipping: ["READY_TO_SHIP", "SHIPPING"],
    completed: ["DELIVERED"],
    cancelled: ["CANCELLED"],
  };
  const requestedStatus = String(query.status || "").trim();

  if (requestedStatus && requestedStatus.toLowerCase() !== "all") {
    const mappedStatuses = statusFilters[requestedStatus.toLowerCase()];
    where.status = mappedStatuses ? { in: mappedStatuses } : requestedStatus;
  }

  const search = String(query.search || "").trim();
  if (search) {
    where.OR = [
      { code: { contains: search, mode: "insensitive" } },
      { shippingAddress: { contains: search, mode: "insensitive" } },
      { note: { contains: search, mode: "insensitive" } },
    ];
  }

  const dateFrom = parseOptionalDate(query.dateFrom);
  const dateTo = parseOptionalDate(query.dateTo, { endOfDay: true });
  if (dateFrom || dateTo) {
    where.createdAt = {
      ...(dateFrom ? { gte: dateFrom } : {}),
      ...(dateTo ? { lte: dateTo } : {}),
    };
  }

  const [items, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        code: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingAddress: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                thumbnail: true,
                images: {
                  where: { deletedAt: null },
                  orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                  take: 1,
                  select: { imageUrl: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.order.count({ where }),
  ]);

  return {
    items: items.map((order) => ({
      ...order,
      totalAmount: toNumber(order.totalAmount),
      shippingFee: toNumber(order.shippingFee),
      items: order.items.map((item) => ({
        ...item,
        price: toNumber(item.price),
      })),
    })),
    total,
  };
}

export {
  listCategories,
  listBranches,
  createOnlineOrder,
  getOnlineOrder,
  listNotifications,
  markNotificationRead,
  analyzeSupportAssistant,
  createCustomerTicket,
  listCustomerTickets,
  findScopedCustomerTicket,
  listCustomerTicketAttachments,
  uploadCustomerTicketAttachments,
  getCategoryBySlug,
  listProducts,
  getProductBySlug,
  listBanners,
  listVideos,
  listPageSections,
  getPageSection,
  listOnlineOrders,
};
