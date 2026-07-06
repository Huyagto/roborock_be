function normalizeAddress(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .replace(/\u0110/g, "D")
    .toLowerCase()
    .trim();
}

const GHN_ADDRESS_PRESETS = {
  q1: {
    districtId: 1442,
    wardCode: "20308",
  },
  q7: {
    districtId: 1449,
    wardCode: "20710",
  },
};

function mapAddressToGhn(address) {
  const normalized = normalizeAddress(address);

  const isQ1 = /(?:^|[^a-z0-9])(?:quan\s*1|q\.?\s*1)(?:[^0-9]|$)/.test(normalized)
    || normalized.includes("ben nghe");
  if (isQ1) {
    return {
      toDistrictId: GHN_ADDRESS_PRESETS.q1.districtId,
      toWardCode: GHN_ADDRESS_PRESETS.q1.wardCode,
    };
  }

  const isQ7 = /(?:^|[^a-z0-9])(?:quan\s*7|q\.?\s*7)(?:[^0-9]|$)/.test(normalized)
    || ["tan hung", "nguyen thi thap"].some((keyword) => normalized.includes(keyword));
  if (isQ7) {
    return {
      toDistrictId: GHN_ADDRESS_PRESETS.q7.districtId,
      toWardCode: GHN_ADDRESS_PRESETS.q7.wardCode,
    };
  }

  return null;
}

export { GHN_ADDRESS_PRESETS, mapAddressToGhn, normalizeAddress };
