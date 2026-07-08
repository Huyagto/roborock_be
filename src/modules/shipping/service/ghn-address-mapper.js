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
  benNghe: {
    districtId: 1442,
    wardCode: "20101",
  },
  tanHung: {
    districtId: 1449,
    wardCode: "20704",
  },
};

function mapAddressToGhn(address) {
  const normalized = normalizeAddress(address);

  const isBenNghe = /(?:^|[^a-z0-9])(?:quan\s*1|q\.?\s*1)(?:[^0-9]|$)/.test(normalized)
    || normalized.includes("ben nghe");
  if (isBenNghe) {
    return {
      toDistrictId: GHN_ADDRESS_PRESETS.benNghe.districtId,
      toWardCode: GHN_ADDRESS_PRESETS.benNghe.wardCode,
    };
  }

  const isTanHung = /(?:^|[^a-z0-9])(?:quan\s*7|q\.?\s*7)(?:[^0-9]|$)/.test(normalized)
    || ["tan hung", "nguyen thi thap"].some((keyword) => normalized.includes(keyword));
  if (isTanHung) {
    return {
      toDistrictId: GHN_ADDRESS_PRESETS.tanHung.districtId,
      toWardCode: GHN_ADDRESS_PRESETS.tanHung.wardCode,
    };
  }

  return null;
}

export { GHN_ADDRESS_PRESETS, mapAddressToGhn, normalizeAddress };
