import {
  listDistrictsRaw,
  listProvincesRaw,
  listWardsRaw,
} from "./ghn.service.js";

const ADMIN_API_BASE_URL = "https://provinces.open-api.vn/api/v2";
const CACHE_TTL_MS = 10 * 60 * 1000;
const responseCache = new Map();

function normalizeText(value = "") {
  return String(value)
    .trim()
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

async function remember(key, load) {
  const cached = responseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const value = await load();
  responseCache.set(key, {
    value,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
  return value;
}

async function getAdminData(path) {
  return remember(`admin:${path}`, async () => {
    const response = await fetch(`${ADMIN_API_BASE_URL}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw {
        status: 502,
        code: "ADMIN_ADDRESS_REQUEST_FAILED",
        message: `Không thể tải dữ liệu địa chỉ hành chính mới (${response.status})`,
        details: payload,
      };
    }

    return payload;
  });
}

function findByName(rows, value, key) {
  const normalizedValue = normalizeText(value);
  if (!normalizedValue) return null;

  return rows.find((row) => {
    const candidate = normalizeText(row?.[key]);
    return candidate && (candidate === normalizedValue || candidate.includes(normalizedValue) || normalizedValue.includes(candidate));
  }) || null;
}

async function loadAdminProvince({ provinceCode, provinceName }) {
  if (provinceCode) {
    const province = await getAdminData(`/p/${Number(provinceCode)}?depth=2`);
    if (province?.code) return province;
  }

  const provinces = await getAdminData("/p/");
  const rows = Array.isArray(provinces) ? provinces : [];
  const matched = findByName(rows, provinceName, "name");

  if (!matched?.code) {
    throw {
      status: 400,
      code: "ADMIN_PROVINCE_NOT_FOUND",
      message: `Không tìm thấy tỉnh/thành mới phù hợp cho "${provinceName || provinceCode || ""}"`,
    };
  }

  return getAdminData(`/p/${Number(matched.code)}?depth=2`);
}

async function loadAdminWard({ provinceCode, provinceName, wardCode, wardName }) {
  const province = await loadAdminProvince({ provinceCode, provinceName });
  const wards = Array.isArray(province?.wards) ? province.wards : [];

  const ward =
    wards.find((item) => String(item.code) === String(wardCode || "")) ||
    findByName(wards, wardName, "name");

  if (!ward?.code) {
    throw {
      status: 400,
      code: "ADMIN_WARD_NOT_FOUND",
      message: `Không tìm thấy phường/xã mới phù hợp cho "${wardName || wardCode || ""}"`,
    };
  }

  return { province, ward };
}

async function loadLegacyWardCandidates(newWardCode) {
  const payload = await getAdminData(`/w/${Number(newWardCode)}/to-legacies/`);
  const rows = Array.isArray(payload) ? payload : [];
  return rows;
}

function ghnProvinceMatches(row, legacyProvinceCode, legacyProvinceName) {
  if (
    legacyProvinceCode &&
    row?.GovernmentCode != null &&
    Number(row.GovernmentCode) === Number(legacyProvinceCode)
  ) return true;
  return Boolean(
    legacyProvinceName
      && (
        normalizeText(row?.ProvinceName) === normalizeText(legacyProvinceName)
        || (Array.isArray(row?.NameExtension) && row.NameExtension.some((value) => normalizeText(value) === normalizeText(legacyProvinceName)))
      ),
  );
}

function ghnDistrictMatches(row, legacyDistrictCode, legacyDistrictName) {
  if (
    legacyDistrictCode &&
    [
      row?.Code,
      row?.DistrictID,
      row?.GovernmentCode,
    ].some((value) => Number(value) === Number(legacyDistrictCode))
  ) return true;
  return Boolean(
    legacyDistrictName
      && normalizeText(row?.DistrictName) === normalizeText(legacyDistrictName),
  );
}

function ghnWardMatches(row, legacyWardName, legacyWardCode) {
  if (
    legacyWardCode &&
    [
      row?.WardCode,
      row?.Code,
      row?.GovernmentCode,
    ].some((value) => String(value || "") === String(legacyWardCode))
  ) {
    return true;
  }

  const names = [
    row?.WardName,
    ...(Array.isArray(row?.NameExtension) ? row.NameExtension : []),
  ]
    .map((value) => normalizeText(value))
    .filter(Boolean);
  const normalizedLegacyWard = normalizeText(legacyWardName);

  return names.some(
    (name) => name === normalizedLegacyWard || name.includes(normalizedLegacyWard) || normalizedLegacyWard.includes(name),
  );
}

async function resolveAdministrativeAddressToGhn({
  provinceCode,
  provinceName,
  wardCode,
  wardName,
}) {
  const { province, ward } = await loadAdminWard({
    provinceCode,
    provinceName,
    wardCode,
    wardName,
  });
  const legacyCandidates = await loadLegacyWardCandidates(ward.code);
  const fallbackCandidate = {
    name: ward.name,
    code: ward.code,
    province_code: province.code,
    province_name: province.name,
    district_code: null,
  };
  const candidates = (legacyCandidates.length ? legacyCandidates : [fallbackCandidate]).sort((left, right) => {
    const leftExactCode = String(left?.code || "") === String(ward.code);
    const rightExactCode = String(right?.code || "") === String(ward.code);
    if (leftExactCode !== rightExactCode) return leftExactCode ? -1 : 1;

    const leftExactName = normalizeText(left?.name) === normalizeText(ward.name);
    const rightExactName = normalizeText(right?.name) === normalizeText(ward.name);
    if (leftExactName !== rightExactName) return leftExactName ? -1 : 1;

    return String(left?.name || "").localeCompare(String(right?.name || ""));
  });
  const ghnProvinces = await listProvincesRaw();

  for (const legacyWard of candidates) {
    const ghnProvince = ghnProvinces.find((row) =>
      ghnProvinceMatches(row, legacyWard.province_code, legacyWard.province_name || province.name),
    );
    if (!ghnProvince?.ProvinceID) continue;

    const ghnDistricts = await listDistrictsRaw(ghnProvince.ProvinceID);
    const districtCandidates = legacyWard.district_code
      ? ghnDistricts.filter((row) => ghnDistrictMatches(row, legacyWard.district_code, legacyWard.district_name))
      : ghnDistricts;

    for (const ghnDistrict of districtCandidates) {
      const ghnWards = await listWardsRaw(ghnDistrict.DistrictID);
      const ghnWard = ghnWards.find((row) =>
        ghnWardMatches(row, legacyWard.name, legacyWard.code),
      );

      if (ghnWard?.WardCode) {
        return {
          toDistrictId: Number(ghnDistrict.DistrictID),
          toWardCode: String(ghnWard.WardCode),
          ghnProvinceId: Number(ghnProvince.ProvinceID),
          ghnProvinceName: ghnProvince.ProvinceName,
          ghnDistrictName: ghnDistrict.DistrictName,
          ghnWardName: ghnWard.WardName,
          provinceCode: Number(province.code),
          provinceName: province.name,
          wardCode: String(ward.code),
          wardName: ward.name,
        };
      }
    }
  }

  throw {
    status: 400,
    code: "GHN_ADDRESS_MAPPING_NOT_FOUND",
    message: `Không thể ánh xạ địa chỉ mới "${ward.name}, ${province.name}" sang mã GHN`,
  };
}

export { resolveAdministrativeAddressToGhn };
