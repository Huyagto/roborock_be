function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .replace(/\u0110/g, "D")
    .toLowerCase()
    .trim();
}

function parseCartItems(value) {
  if (!value) return [];

  try {
    const parsedValue =
      typeof value === "string" ? JSON.parse(value) : value;
    if (!Array.isArray(parsedValue)) return [];

    return parsedValue
      .map((item) => ({
        productId: Number(item.productId),
        quantity: Math.max(1, Number(item.quantity) || 1),
      }))
      .filter(
        (item) =>
          Number.isInteger(item.productId) && item.productId > 0,
      );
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
    new RegExp(
      `(?:^|[^a-z0-9])quan\\s+${districtNumber}(?:[^a-z0-9]|$)`,
    ).test(normalizedAddress) ||
    new RegExp(
      `(?:^|[^a-z0-9])q${districtNumber}(?:[^a-z0-9]|$)`,
    ).test(normalizedAddress);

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
  const districtCenter = HCMC_DISTRICT_CENTERS.get(
    addressDistrictNumber,
  );
  if (districtCenter) return districtCenter;

  const matchedBranch = branches.find((branch) => {
    if (branch.latitude == null || branch.longitude == null) return false;

    const branchDistrict = normalizeText(branch.district);
    const branchDistrictNumber = getDistrictNumber(branchDistrict);
    if (
      addressDistrictNumber != null &&
      branchDistrictNumber === addressDistrictNumber
    ) {
      return true;
    }

    return (
      branchDistrict.length >= 3 &&
      normalizedAddress.includes(branchDistrict)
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
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(lngDelta / 2) ** 2;

  return (
    2 *
    earthRadiusKm *
    Math.asin(Math.sqrt(haversine))
  );
}

function formatDistance(distanceKm) {
  if (!Number.isFinite(distanceKm)) return null;
  if (distanceKm < 1) {
    return `${Math.max(
      100,
      Math.round((distanceKm * 1000) / 100) * 100,
    )} m`;
  }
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
  const cityMatched = branchCity
    ? address.includes(branchCity)
    : false;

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
      ? {
          latitude: Number(latitude),
          longitude: Number(longitude),
        }
      : null;
  const inferredCoordinates = explicitCoordinates
    ? null
    : inferCoordinatesFromAddress(branches, normalizedLocationText);
  const customerCoordinates =
    explicitCoordinates || inferredCoordinates;

  const scoredBranches = branches
    .filter(
      (branch) =>
        !requireInStock || branch.stockStatus === "IN_STOCK",
    )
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

  return scoredBranches.sort((left, right) => {
    if (left.stockRank !== right.stockRank) {
      return left.stockRank - right.stockRank;
    }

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

    if (
      Number(left.sortOrder || 0) !== Number(right.sortOrder || 0)
    ) {
      return (
        Number(left.sortOrder || 0) -
        Number(right.sortOrder || 0)
      );
    }

    return String(left.name || "").localeCompare(
      String(right.name || ""),
    );
  });
}

export {
  parseCartItems,
  sortBranchesForCustomer,
  toCoordinate,
};
