import prisma from "@/config/prisma.js";
import { remember } from "@/shared/cache/memory-cache.js";
import { estimateShippingFee } from "@/shared/services/shipping.service.js";
import { calculateFee as calculateGhnFee } from "@/modules/shipping/service/ghn.service.js";
import { getGhnShopId } from "@/modules/shipping/service/shipping.service.js";
import { resolveAdministrativeAddressToGhn } from "@/modules/shipping/service/admin-address-mapper.service.js";
import { normalizeText, toNumber } from "@/modules/client/service/client-service.helpers.js";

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

async function listBranches(query = {}) {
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

export {
  listBranches,
  resolveNearestBranchForCustomerTicket,
  resolveNearestBranchForOrder,
};
