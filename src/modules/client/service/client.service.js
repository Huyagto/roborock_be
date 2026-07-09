import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import prisma from "@/config/prisma.js";
import env from "@/config/env.js";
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

const TECHNICAL_TICKET_TYPES = new Set(["PRODUCT_FAULT", "WARRANTY"]);
const TECHNICAL_ELIGIBLE_STATUSES = new Set([
  "SHIPPING",
  "DELIVERED",
  "COMPLETED",
  "RECEIVED",
]);

const CUSTOMER_TICKET_SOURCES = {
  AI_ASSISTANT: "AI_ASSISTANT",
  CUSTOMER_FORM: "CUSTOMER_FORM",
  AI_ASSISTANT_FALLBACK: "AI_ASSISTANT_FALLBACK",
};

const SUPPORT_INTENT_RULES = [
  { type: "WARRANTY", keywords: ["bao hanh", "warranty", "yeu cau bao hanh"] },
  { type: "PRODUCT_FAULT", keywords: ["bao loi", "loi", "hong", "khong hoat dong", "khong chay", "khong sac"] },
  { type: "ORDER_SUPPORT", keywords: ["don hang", "giao hang", "ship", "thanh toan", "huy don", "chua nhan"] },
  { type: "FEEDBACK", keywords: ["gop y", "phan hoi", "danh gia", "feedback"] },
];

const ASSISTANT_KNOWLEDGE_TOPICS = {
  GENERAL_HELP: "GENERAL_HELP",
  PRODUCT_ADVICE: "PRODUCT_ADVICE",
  WARRANTY_POLICY: "WARRANTY_POLICY",
  ORDER_GUIDANCE: "ORDER_GUIDANCE",
};

const SUPPORT_ASSISTANT_AI_MODES = new Set(["DISABLED", "ON_DEMAND", "ALWAYS"]);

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

function getSupportAssistantAiMode() {
  const mode = String(env.SUPPORT_ASSISTANT_AI_MODE || "ON_DEMAND").trim().toUpperCase();
  return SUPPORT_ASSISTANT_AI_MODES.has(mode) ? mode : "ON_DEMAND";
}

function scoreIntentStrength(message, type) {
  const normalizedMessage = normalizeText(message);
  const rule = SUPPORT_INTENT_RULES.find((item) => item.type === type);
  if (!rule) return 0;

  return rule.keywords.reduce(
    (total, keyword) => total + (normalizedMessage.includes(keyword) ? 1 : 0),
    0,
  );
}

function detectRuleBasedMissingFields({
  type,
  message,
  matchedOrder,
  matchedProduct,
}) {
  const normalizedMessage = normalizeText(message);
  const missingFields = [];

  const hasPurchaseTimeHint =
    /\b(ngay|thang|nam|tuan|hom qua|hom nay|vua mua|moi mua|\d{1,2}\/\d{1,2}|\d{4})\b/i.test(normalizedMessage);
  const hasIssueDetailsHint =
    normalizedMessage.length >= 18
    && /(?:loi|hong|khong|bao|on|sac|hut|giao|thanh toan|bao hanh|tu van|phan anh)/.test(normalizedMessage);
  const hasProductHint =
    /(?:robot|dock|phu kien|model|qrevo|saros|q7|maxv|h5|s8|s7|dyad)/.test(normalizedMessage);

  if (type === "ORDER_SUPPORT" && !matchedOrder) {
    if (!extractOrderCodeCandidates(message).length) missingFields.push("ORDER_REFERENCE");
    if (!hasPurchaseTimeHint) missingFields.push("PURCHASE_TIME");
  }

  if (type === "PRODUCT_FAULT" || type === "WARRANTY") {
    if (!matchedOrder) {
      missingFields.push("ORDER_REFERENCE");
      if (!hasPurchaseTimeHint) missingFields.push("PURCHASE_TIME");
    }

    if (!matchedProduct && !hasProductHint) {
      missingFields.push("PRODUCT_NAME");
    }

    if (!hasIssueDetailsHint) {
      missingFields.push("ISSUE_DETAILS");
    }
  }

  return [...new Set(missingFields)];
}

function buildRuleBasedFollowUpQuestion(type, missingFields = []) {
  if (missingFields.includes("ORDER_REFERENCE")) {
    if (type === "ORDER_SUPPORT") {
      return "Bạn gửi thêm giúp mình mã đơn, thời gian mua gần đúng hoặc tên sản phẩm trong đơn để mình tra nhanh hơn nhé.";
    }

    return "Bạn gửi thêm giúp mình mã đơn, thời gian mua gần đúng hoặc tên sản phẩm/model để mình kiểm tra đúng thiết bị nhé.";
  }

  if (missingFields.includes("PRODUCT_NAME")) {
    return "Bạn cho mình biết cụ thể sản phẩm nào đang cần hỗ trợ nhé: robot, dock hay phụ kiện?";
  }

  if (missingFields.includes("ISSUE_DETAILS")) {
    return "Bạn mô tả rõ hơn giúp mình lỗi đang gặp hoặc tình trạng cần hỗ trợ nhé.";
  }

  if (missingFields.includes("PURCHASE_TIME")) {
    return "Bạn nhớ giúp mình thời gian mua gần đúng để mình đối chiếu đơn hàng nhanh hơn nhé.";
  }

  return "";
}

function detectAssistantKnowledgeTopic(message, type) {
  const normalizedMessage = normalizeText(message);

  if (
    /^(?:ban la ai|ai vay|gioi thieu|ban lam duoc gi|co the lam gi|ho tro duoc gi)\b/.test(normalizedMessage)
  ) {
    return ASSISTANT_KNOWLEDGE_TOPICS.GENERAL_HELP;
  }

  if (
    /(?:san pham|model|mau nao|tu van|goi y|so sanh|chon mua|phu hop|robot hut bui|may hut bui|dock|phu kien)/.test(normalizedMessage)
    && type === "GENERAL"
  ) {
    return ASSISTANT_KNOWLEDGE_TOPICS.PRODUCT_ADVICE;
  }

  if (
    /(?:chinh sach bao hanh|dieu kien bao hanh|thoi han bao hanh|bao hanh bao lau|duoc bao hanh)/.test(normalizedMessage)
    && type === "GENERAL"
  ) {
    return ASSISTANT_KNOWLEDGE_TOPICS.WARRANTY_POLICY;
  }

  if (
    /(?:kiem tra don|tra cuu don|ma don|giao hang khi nao|thanh toan the nao)/.test(normalizedMessage)
    && type === "GENERAL"
  ) {
    return ASSISTANT_KNOWLEDGE_TOPICS.ORDER_GUIDANCE;
  }

  return ASSISTANT_KNOWLEDGE_TOPICS.GENERAL_HELP;
}

function shouldAutoCreateTicket({
  type,
  knowledgeTopic,
  needsMoreInfo,
  matchedOrder,
  matchedProduct,
  message,
}) {
  if (needsMoreInfo) return false;

  if (type === "ORDER_SUPPORT") return true;
  if (type === "FEEDBACK") return true;
  if (type === "PRODUCT_FAULT") return true;
  if (type === "WARRANTY" && matchedOrder && matchedProduct) return true;

  const normalizedMessage = normalizeText(message);
  const explicitEscalation =
    /(?:tao ticket|mo ticket|gui yeu cau|khieu nai|phan anh|bao loi|can nhan vien|can ho tro truc tiep)/.test(normalizedMessage);

  if (explicitEscalation) return true;

  if (
    type === "GENERAL"
    && [
      ASSISTANT_KNOWLEDGE_TOPICS.PRODUCT_ADVICE,
      ASSISTANT_KNOWLEDGE_TOPICS.WARRANTY_POLICY,
      ASSISTANT_KNOWLEDGE_TOPICS.ORDER_GUIDANCE,
      ASSISTANT_KNOWLEDGE_TOPICS.GENERAL_HELP,
    ].includes(knowledgeTopic)
  ) {
    return false;
  }

  return false;
}

function buildKnowledgeAssistantReply({
  knowledgeTopic,
  message,
  matchedOrder,
}) {
  const normalizedMessage = normalizeText(message);

  if (/^(?:ban la ai|ai vay|gioi thieu|ban lam duoc gi|co the lam gi|ho tro duoc gi)\b/.test(normalizedMessage)) {
    return "Mình là trợ lý AI của hệ thống Roborock. Mình có thể tư vấn sản phẩm, gợi ý model phù hợp theo nhu cầu, giải thích chính sách bảo hành, hướng dẫn kiểm tra đơn hàng và khi cần thì tạo ticket để service tiếp nhận. Bạn cứ hỏi tự nhiên, mình sẽ trả lời hoặc chuyển đúng luồng hỗ trợ cho bạn.";
  }

  if (knowledgeTopic === ASSISTANT_KNOWLEDGE_TOPICS.PRODUCT_ADVICE) {
    if (/(?:thu cung|long thu|meo|cho)/.test(normalizedMessage)) {
      return "Mình tư vấn sản phẩm được nhé. Nếu nhà bạn có thú cưng, bạn có thể ưu tiên dòng robot hút bụi có lực hút mạnh, chống rối tóc tốt và dock tự động làm sạch. Bạn muốn mình gợi ý theo diện tích nhà, có thú cưng hay nhu cầu lau sàn kỹ hơn?";
    }

    if (/(?:can ho|chung cu|nha pho|biet thu|dien tich)/.test(normalizedMessage)) {
      return "Mình tư vấn sản phẩm được nhé. Bạn cho mình biết thêm loại nhà, diện tích, có mấy tầng và bạn ưu tiên hút bụi mạnh, lau sạch hay dock tự động để mình gợi ý đúng dòng phù hợp hơn.";
    }

    return "Có nhé, mình có thể tư vấn sản phẩm của hệ thống. Bạn đang muốn tìm robot hút bụi, máy hút bụi lau nhà, dock hay phụ kiện? Nếu có thể, bạn nói thêm nhu cầu như diện tích nhà, có thú cưng, nhiều tóc/rác mịn hay muốn dock tự giặt giẻ để mình gợi ý sát hơn.";
  }

  if (knowledgeTopic === ASSISTANT_KNOWLEDGE_TOPICS.WARRANTY_POLICY) {
    return "Mình có thể tư vấn chính sách bảo hành cho bạn. Bạn muốn hỏi về thời hạn bảo hành, điều kiện được bảo hành, trường hợp từ chối bảo hành hay cần kiểm tra cho một sản phẩm cụ thể?";
  }

  if (knowledgeTopic === ASSISTANT_KNOWLEDGE_TOPICS.ORDER_GUIDANCE) {
    if (matchedOrder?.code) {
      return `Mình thấy bạn có thể đang nói tới đơn ${matchedOrder.code}. Nếu bạn muốn mình hỗ trợ xử lý trực tiếp cho đơn này thì mình có thể tiếp tục hỏi thêm để tạo yêu cầu luôn.`;
    }

    return "Mình có thể hỗ trợ phần đơn hàng nhé. Nếu bạn muốn tra cứu chính xác hơn, bạn gửi thêm mã đơn, thời gian mua hoặc tên sản phẩm trong đơn để mình hướng dẫn đúng hơn.";
  }

  return "Mình có thể hỗ trợ theo nhiều hướng trong hệ thống như tư vấn sản phẩm, hướng dẫn bảo hành, kiểm tra đơn hàng hoặc tạo yêu cầu cho service. Bạn cứ hỏi tự nhiên, mình sẽ nhận diện đúng ngữ cảnh rồi hỗ trợ tiếp.";
}

function shouldUseOpenAIForSupport({
  message,
  type,
  matchedOrder,
  matchedProduct,
  missingFields,
}) {
  const mode = getSupportAssistantAiMode();
  if (mode === "DISABLED") return false;
  if (mode === "ALWAYS") return true;

  const normalizedMessage = normalizeText(message);
  const messageLength = normalizedMessage.length;
  const triggerLength = Math.max(120, Number(env.SUPPORT_ASSISTANT_OPENAI_TRIGGER_CHARS || 220));
  const intentStrength = scoreIntentStrength(message, type);
  const hasMultipleOrderCodes = extractOrderCodeCandidates(message).length > 1;
  const hasManyLines = String(message || "").split("\n").filter(Boolean).length >= 5;
  const unresolvedTechnical = (type === "PRODUCT_FAULT" || type === "WARRANTY")
    && (!matchedOrder || !matchedProduct);
  const broadGeneralRequest = type === "GENERAL" && messageLength >= 80;

  return (
    hasMultipleOrderCodes
    || hasManyLines
    || messageLength >= triggerLength
    || (missingFields.length >= 2 && unresolvedTechnical && messageLength >= 90)
    || (intentStrength === 0 && messageLength >= 60)
    || broadGeneralRequest
  );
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

function deriveAiSuggestedDepartment(type, { orderId = null, productId = null } = {}) {
  return deriveTargetDepartment(type, { orderId, productId }) === ROLES.TECHNICAL_STAFF
    ? ROLES.TECHNICAL_STAFF
    : null;
}

function sanitizeAssistantCustomerSummary(value) {
  const summary = String(value || "").trim();
  if (!summary) return "";

  const normalized = summary.toLowerCase();
  const thirdPersonPrefixes = [
    "khach can",
    "khach dang",
    "khach muon",
    "khách cần",
    "khách đang",
    "khách muốn",
    "customer needs",
    "customer wants",
    "the customer",
  ];

  if (thirdPersonPrefixes.some((prefix) => normalized.startsWith(prefix))) {
    return "";
  }

  return summary;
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
  needsMoreInfo = false,
  followUpQuestion = "",
}) {
  const parts = [];

  if (needsMoreInfo) {
    if (customerSummary) {
      parts.push(customerSummary);
    }
    if (followUpQuestion) {
      parts.push(followUpQuestion);
    }
    return parts.join(" ");
  }

  if (matchedOrder) {
    parts.push(`Tôi đã tìm thấy đơn phù hợp ${matchedOrder.code || `#${matchedOrder.id}`}.`);
  }

  if (matchedProduct) {
    parts.push(`Sản phẩm liên quan có thể là ${matchedProduct.name}${matchedProduct.sku ? ` (${matchedProduct.sku})` : ""}.`);
  }

  if (["PRODUCT_FAULT", "WARRANTY"].includes(type)) {
    if (eligibleForTechnical && matchedOrder && matchedProduct) {
      parts.push("Tôi đã có đủ thông tin để tạo ticket và chuyển service tiếp nhận trước, sau đó có thể chuyển kỹ thuật nếu cần.");
    } else {
      parts.push("Tôi đã có thể tạo ticket để service tiếp nhận trước và kiểm tra thêm nếu cần.");
    }
  } else if (targetDepartment === ROLES.CUSTOMER_SERVICE_STAFF) {
    parts.push("Tôi đã có thể tạo ticket để service tiếp nhận cho bạn.");
  }

  return parts.join(" ");
}

async function analyzeSupportAssistant(customerId, payload) {
  const message = String(payload.message || "").trim();
  const orders = await listCustomerOrdersForAssistant(customerId);
  const ruleBasedType = inferSupportIntent(message);
  const initialMatch = chooseBestOrderMatch(orders, message);
  const ruleBasedMissingFields = detectRuleBasedMissingFields({
    type: ruleBasedType,
    message,
    matchedOrder: initialMatch.matchedOrder,
    matchedProduct: initialMatch.matchedProduct,
  });
  const preferOpenAI = shouldUseOpenAIForSupport({
    message,
    type: ruleBasedType,
    matchedOrder: initialMatch.matchedOrder,
    matchedProduct: initialMatch.matchedProduct,
    missingFields: ruleBasedMissingFields,
  });

  let aiAnalysis = null;
  if (preferOpenAI) {
    try {
      aiAnalysis = await analyzeSupportMessageWithOpenAI({
        message,
        orders,
      });
    } catch (error) {
      console.error("OpenAI support assistant fallback:", error?.message || error);
    }
  }

  const inferredType =
    normalizeAssistantIntent(aiAnalysis?.intent) || ruleBasedType;
  const { matchedOrder, matchedProduct } = chooseBestOrderMatch(orders, message, {
    mentionedOrderCode: aiAnalysis?.mentionedOrderCode,
    mentionedProductHints: aiAnalysis?.mentionedProductHints,
  });
  const effectiveMissingFields = aiAnalysis
    ? Array.isArray(aiAnalysis?.missingFields)
      ? aiAnalysis.missingFields
      : []
    : detectRuleBasedMissingFields({
        type: inferredType,
        message,
        matchedOrder,
        matchedProduct,
      });
  const eligibleForTechnical =
    !!matchedOrder &&
    !!matchedProduct &&
    TECHNICAL_ELIGIBLE_STATUSES.has(String(matchedOrder.status || "").toUpperCase());

  const draftType = inferredType;
  const draftOrderId = matchedOrder?.id ? Number(matchedOrder.id) : null;
  const draftProductId = matchedProduct?.id ? Number(matchedProduct.id) : null;
  const branchId = matchedOrder?.branchId ? Number(matchedOrder.branchId) : null;
  const aiSuggestedDepartment = eligibleForTechnical
    ? deriveAiSuggestedDepartment(draftType, {
        orderId: draftOrderId,
        productId: draftProductId,
      })
    : null;
  const sanitizedCustomerSummary = sanitizeAssistantCustomerSummary(
    aiAnalysis?.customerSummary,
  );
  const subject = String(aiAnalysis?.suggestedSubject || "").trim() || buildAssistantSubject({
    type: draftType,
    matchedProduct,
    matchedOrder,
    message,
  });
  const normalizedSuggestedMessage = String(aiAnalysis?.suggestedMessage || "").trim();
  const targetDepartment = ROLES.CUSTOMER_SERVICE_STAFF;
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
  const ruleBasedNeedsMoreInfo = effectiveMissingFields.length > 0;
  const aiNeedsMoreInfo = aiAnalysis ? Boolean(aiAnalysis?.needsMoreInfo) : ruleBasedNeedsMoreInfo;
  const followUpQuestion = String(
    aiAnalysis?.followUpQuestion
      || buildRuleBasedFollowUpQuestion(inferredType, effectiveMissingFields)
      || "",
  ).trim();
  const missingFields = effectiveMissingFields;
  const knowledgeTopic = detectAssistantKnowledgeTopic(message, inferredType);
  const shouldCreateTicket = shouldAutoCreateTicket({
    type: inferredType,
    knowledgeTopic,
    needsMoreInfo: aiNeedsMoreInfo,
    matchedOrder,
    matchedProduct,
    message,
  });
  const analysisSource = aiAnalysis
    ? "openai+db"
    : preferOpenAI
      ? "openai-fallback-rules+db"
      : "rules+db";
  const assistantReply = aiNeedsMoreInfo
    ? buildAssistantReply({
        type: draftType,
        matchedOrder,
        matchedProduct,
        targetDepartment: aiSuggestedDepartment || targetDepartment,
        eligibleForTechnical,
        customerSummary: sanitizedCustomerSummary,
        needsMoreInfo: aiNeedsMoreInfo,
        followUpQuestion,
      })
    : shouldCreateTicket
      ? buildAssistantReply({
          type: draftType,
          matchedOrder,
          matchedProduct,
          targetDepartment: aiSuggestedDepartment || targetDepartment,
          eligibleForTechnical,
          customerSummary: sanitizedCustomerSummary,
          needsMoreInfo: false,
          followUpQuestion: "",
        })
      : buildKnowledgeAssistantReply({
          knowledgeTopic,
          message,
          matchedOrder,
          matchedProduct,
        });

  return {
    reply: assistantReply,
    intent: inferredType,
    confidence,
    customerSummary: sanitizedCustomerSummary || message,
    targetDepartment,
    analysisSource,
    mentionedOrderCode: aiAnalysis?.mentionedOrderCode || null,
    mentionedProductHints: Array.isArray(aiAnalysis?.mentionedProductHints) ? aiAnalysis.mentionedProductHints : [],
    needsMoreInfo: aiNeedsMoreInfo,
    followUpQuestion: followUpQuestion || null,
    missingFields,
    knowledgeTopic,
    shouldCreateTicket,
    recommendedAction: aiNeedsMoreInfo
      ? "ASK_FOLLOW_UP"
      : shouldCreateTicket
        ? "CREATE_TICKET"
        : "RESPOND_ONLY",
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
      aiSuggestedDepartment,
      aiReason: aiAnalysis?.reason || (preferOpenAI
        ? "OpenAI không khả dụng hoặc không cần thiết, dùng rule-based + DB"
        : "Rule-based + DB"),
    },
    suggestedTicket: {
      type: draftType,
      subject,
      message: normalizedSuggestedMessage || message,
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
  const products = await prisma.product.findMany({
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
    db: prisma,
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

  return prisma.$transaction(async (tx) => {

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
  }, { timeout: 15000, maxWait: 10000 });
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

function buildCustomerTicketSelect() {
  return {
    id: true,
    type: true,
    status: true,
    subject: true,
    message: true,
    createdAt: true,
    updatedAt: true,
    branch: { select: { id: true, name: true } },
    customer: { select: { id: true, fullName: true, email: true } },
    product: { select: { id: true, name: true, sku: true } },
    order: { select: { id: true, code: true, status: true } },
  };
}

function buildCustomerTicketSelectWithAiFields() {
  return {
    ...buildCustomerTicketSelect(),
    source: true,
    metadata: true,
  };
}

function isMissingCustomerTicketAiColumnError(error) {
  const message = String(error?.message || "");
  return message.includes("customer_tickets")
    && (message.includes("column `source") || message.includes("column `metadata"));
}

async function createCustomerTicketRecord(customerId, payload, options = {}) {
  const type = String(payload.type || "GENERAL").toUpperCase();
  const isTechnicalTicket = TECHNICAL_TICKET_TYPES.has(type);
  const source = String(options.source || CUSTOMER_TICKET_SOURCES.CUSTOMER_FORM).trim();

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
    linkedOrder = await prisma.order.findFirst({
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
      !TECHNICAL_ELIGIBLE_STATUSES.has(String(linkedOrder.status || "").toUpperCase())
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
    const nearestBranch = await resolveNearestBranchForCustomerTicket(customerId);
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
    linkedProduct = await prisma.product.findUnique({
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

  const aiSuggestedDepartment =
    options.aiSuggestedDepartment === ROLES.TECHNICAL_STAFF
      ? ROLES.TECHNICAL_STAFF
      : deriveAiSuggestedDepartment(type, {
          orderId: payload.orderId ? Number(payload.orderId) : null,
          productId: payload.productId ? Number(payload.productId) : null,
        });
  const metadata = {
    ...(options.metadata && typeof options.metadata === "object" ? options.metadata : {}),
    currentDepartment: ROLES.CUSTOMER_SERVICE_STAFF,
    targetDepartment: ROLES.CUSTOMER_SERVICE_STAFF,
    aiSuggestedDepartment: aiSuggestedDepartment || null,
  };

  const baseCreateData = {
    type,
    status: "OPEN",
    subject: payload.subject,
    message: payload.message,
    customer: { connect: { id: Number(customerId) } },
    ...(branchId ? { branch: { connect: { id: Number(branchId) } } } : {}),
    ...(payload.orderId ? { order: { connect: { id: Number(payload.orderId) } } } : {}),
    ...(payload.productId ? { product: { connect: { id: Number(payload.productId) } } } : {}),
  };

  let ticket;
  try {
    ticket = await prisma.customerTicket.create({
      data: {
        ...baseCreateData,
        source,
        metadata,
      },
      select: buildCustomerTicketSelectWithAiFields(),
    });
  } catch (error) {
    if (!isMissingCustomerTicketAiColumnError(error)) {
      throw error;
    }

    ticket = await prisma.customerTicket.create({
      data: baseCreateData,
      select: buildCustomerTicketSelect(),
    });
  }

  try {
    const serviceRecipients = await findServiceStaffRecipients(prisma, branchId);
    if (serviceRecipients.length) {
      await prisma.notification.createMany({
        data: serviceRecipients.map((recipient) => ({
          userId: recipient.id,
          title: `Yêu cầu hỗ trợ #${ticket.id}`,
          message: `${ticket.customer?.fullName || ticket.customer?.email || "Khách hàng"} gửi yêu cầu ${ticket.type}: ${ticket.subject}`,
        })),
      });
    }
  } catch (notificationError) {
    console.error("Failed to notify service staff for customer ticket:", notificationError?.message || notificationError);
  }

  return ticket;
}

async function createCustomerTicket(customerId, payload) {
  return createCustomerTicketRecord(customerId, payload, {
    source: CUSTOMER_TICKET_SOURCES.CUSTOMER_FORM,
  });
}

async function createCustomerTicketWithAssistant(customerId, payload) {
  const message = String(payload.message || "").trim();
  if (!message) {
    throw {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Message is required",
    };
  }

  let analysis = null;
  let verification = {
    matchedOrder: null,
    matchedProduct: null,
    aiSuggestedDepartment: null,
  };
  let ticketPayload = {
    type: "GENERAL",
    subject: "Yêu cầu hỗ trợ từ khách hàng",
    message,
  };
  let reply =
    "Tôi đã tạo phiếu hỗ trợ cho bạn. Service sẽ tiếp nhận và phản hồi sớm nhất.";
  let source = CUSTOMER_TICKET_SOURCES.AI_ASSISTANT;
  let metadata = {
    assistantMode: "auto_create",
  };

  try {
    analysis = await analyzeSupportAssistant(customerId, { message });
    if (analysis?.recommendedAction === "RESPOND_ONLY" && !analysis?.shouldCreateTicket) {
      return {
        reply: String(analysis?.reply || "").trim() || "Mình đã trả lời theo thông tin hiện có cho bạn rồi nhé.",
        createdTicket: null,
        suggestedTicket: null,
        analysis: {
          intent: analysis?.intent || "GENERAL",
          confidence: Number.isFinite(Number(analysis?.confidence))
            ? Number(analysis.confidence)
            : 0,
          customerSummary: analysis?.customerSummary || message,
          reason: analysis?.verification?.aiReason || "Assistant chose to respond without creating a ticket",
          mentionedOrderCode: analysis?.mentionedOrderCode || null,
          mentionedProductHints: analysis?.mentionedProductHints || [],
          suggestedSubject: null,
          suggestedMessage: null,
          knowledgeTopic: analysis?.knowledgeTopic || null,
          recommendedAction: analysis?.recommendedAction || "RESPOND_ONLY",
        },
        verification: analysis?.verification || verification,
      };
    }

    const draft = analysis?.suggestedTicket || {};
    verification = {
      matchedOrder: analysis?.verification?.matchedOrder || null,
      matchedProduct: analysis?.verification?.matchedProduct || null,
      aiSuggestedDepartment: analysis?.verification?.aiSuggestedDepartment || null,
    };
    ticketPayload = {
      type: REQUEST_TYPE_VALUES.has(String(draft.type || "").toUpperCase())
        ? String(draft.type).toUpperCase()
        : "GENERAL",
      subject: String(draft.subject || "").trim() || "Yêu cầu hỗ trợ từ khách hàng",
      message: String(draft.message || "").trim() || message,
      ...(draft.orderId ? { orderId: Number(draft.orderId) } : {}),
      ...(draft.productId ? { productId: Number(draft.productId) } : {}),
      ...(draft.branchId ? { branchId: Number(draft.branchId) } : {}),
    };
    reply = String(analysis?.reply || "").trim() || reply;
    metadata = {
      ...metadata,
      analysisSource: analysis?.analysisSource || "rules+db",
      aiConfidence: Number.isFinite(Number(analysis?.confidence))
        ? Math.min(1, Math.max(0, Number(analysis.confidence)))
        : null,
      aiIntent: analysis?.intent || ticketPayload.type,
      aiReason: analysis?.verification?.aiReason || null,
      customerSummary: analysis?.customerSummary || null,
      originalMessage: message,
      matchedOrderId: verification.matchedOrder?.id || null,
      matchedProductId: verification.matchedProduct?.id || null,
    };
  } catch (error) {
    console.error("Assistant ticket creation fallback:", error?.message || error);
    source = CUSTOMER_TICKET_SOURCES.AI_ASSISTANT_FALLBACK;
    metadata = {
      ...metadata,
      fallbackReason: error?.message || "AI analysis failed",
      originalMessage: message,
    };
  }

  const createdTicket = await createCustomerTicketRecord(customerId, ticketPayload, {
    source,
    metadata,
    aiSuggestedDepartment: verification.aiSuggestedDepartment,
  });

  return {
    reply,
    createdTicket,
    suggestedTicket: ticketPayload,
    analysis: {
      intent: analysis?.intent || ticketPayload.type,
      confidence: Number.isFinite(Number(analysis?.confidence))
        ? Number(analysis.confidence)
        : 0,
      customerSummary: analysis?.customerSummary || message,
      reason: analysis?.verification?.aiReason || metadata.fallbackReason || "Fallback to service ticket creation",
      mentionedOrderCode: analysis?.mentionedOrderCode || verification.matchedOrder?.code || null,
      mentionedProductHints: analysis?.mentionedProductHints
        || (verification.matchedProduct?.name
          ? [verification.matchedProduct.name, verification.matchedProduct.sku].filter(Boolean)
          : []),
      suggestedSubject: ticketPayload.subject,
      suggestedMessage: ticketPayload.message,
    },
    verification,
  };
}

async function listCustomerTickets(customerId, query = {}) {
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));

  let tickets;
  try {
    tickets = await prisma.customerTicket.findMany({
      where: {
        customerId: Number(customerId),
      },
      select: {
        id: true,
        type: true,
        status: true,
        subject: true,
        message: true,
        source: true,
        metadata: true,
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
  } catch (error) {
    if (!isMissingCustomerTicketAiColumnError(error)) {
      throw error;
    }

    tickets = await prisma.customerTicket.findMany({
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
  }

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
  createCustomerTicketWithAssistant,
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
