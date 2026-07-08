import env from "@/config/env.js";

function assertGhnConfig() {
  if (!env.GHN_BASE_URL || !env.GHN_TOKEN) {
    throw {
      status: 500,
      code: "GHN_CONFIG_MISSING",
      message: "Thiếu cấu hình GHN_BASE_URL hoặc GHN_TOKEN",
    };
  }
  if (env.GHN_BASE_URL.includes("dev-online-gateway")) {
    throw {
      status: 500,
      code: "GHN_PRODUCTION_REQUIRED",
      message: "GHN_BASE_URL phải dùng production online-gateway",
    };
  }
}

async function getGhn(path) {
  assertGhnConfig();
  const response = await fetch(
    `${env.GHN_BASE_URL.replace(/\/$/, "")}${path}`,
    {
      method: "GET",
      headers: { Token: env.GHN_TOKEN },
    },
  );
  const raw = await response.json().catch(() => null);
  if (!response.ok || raw?.code !== 200) {
    throw {
      status: 502,
      code: "GHN_REQUEST_FAILED",
      message: raw?.message || `GHN trả về lỗi HTTP ${response.status}`,
      details: raw,
    };
  }
  return Array.isArray(raw.data) ? raw.data : [];
}

async function postGhn(path, shopId, body) {
  assertGhnConfig();
  const response = await fetch(
    `${env.GHN_BASE_URL.replace(/\/$/, "")}${path}`,
    {
      method: "POST",
      headers: {
        Token: env.GHN_TOKEN,
        ShopId: String(shopId),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  const raw = await response.json().catch(() => null);
  if (!response.ok || raw?.code !== 200) {
    throw {
      status: 502,
      code: "GHN_REQUEST_FAILED",
      message: raw?.message || `GHN trả về lỗi HTTP ${response.status}`,
      details: raw,
    };
  }
  return raw;
}

async function calculateFee(shopId, payload) {
  const raw = await postGhn("/v2/shipping-order/fee", shopId, {
    ...(payload.serviceId ? { service_id: payload.serviceId } : {}),
    ...(payload.serviceTypeId
      ? { service_type_id: payload.serviceTypeId }
      : {}),
    insurance_value: payload.insuranceValue,
    to_district_id: Number(payload.toDistrictId),
    to_ward_code: String(payload.toWardCode),
    weight: payload.weight,
    length: payload.length,
    width: payload.width,
    height: payload.height,
  });
  return {
    fee: raw?.data?.total ?? raw?.data?.service_fee ?? 0,
    shopId: String(shopId),
    raw,
  };
}

async function listProvincesRaw() {
  return getGhn("/master-data/province");
}

async function listProvinces() {
  const rows = await listProvincesRaw();
  return rows.map((row) => ({
    code: String(row.ProvinceID),
    name: row.ProvinceName,
    provinceId: Number(row.ProvinceID),
    provinceName: row.ProvinceName,
  }));
}

async function listDistrictsRaw(provinceId) {
  return getGhn(
    `/master-data/district?province_id=${Number(provinceId)}`,
  );
}

async function listDistricts(provinceId) {
  const rows = await listDistrictsRaw(provinceId);
  return rows.map((row) => ({
    code: String(row.DistrictID),
    name: row.DistrictName,
    districtId: Number(row.DistrictID),
    districtName: row.DistrictName,
    provinceId: Number(row.ProvinceID),
  }));
}

async function listWardsRaw(districtId) {
  return getGhn(
    `/master-data/ward?district_id=${Number(districtId)}`,
  );
}

async function listWards(districtId) {
  const rows = await listWardsRaw(districtId);
  return rows.map((row) => ({
    code: String(row.WardCode),
    name: row.WardName,
    wardCode: String(row.WardCode),
    wardName: row.WardName,
    districtId: Number(row.DistrictID),
  }));
}

export {
  calculateFee,
  listDistricts,
  listDistrictsRaw,
  listProvinces,
  listProvincesRaw,
  listWards,
  listWardsRaw,
};
