import env from "../src/config/env.js";

const baseUrl = String(env.GHN_BASE_URL || "").replace(/\/$/, "");
const token = env.GHN_TOKEN;

if (!baseUrl || !token) {
  throw new Error("GHN_BASE_URL and GHN_TOKEN are required");
}

function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .replace(/\u0110/g, "D")
    .toLowerCase()
    .trim();
}

async function getMasterData(path) {
  const response = await fetch(`${baseUrl}${path}`, { headers: { Token: token } });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.code !== 200) {
    throw new Error(payload?.message || `GHN master-data request failed (${response.status})`);
  }
  return Array.isArray(payload.data) ? payload.data : [];
}

const provinces = await getMasterData("/master-data/province");
const hcm = provinces.find((province) => normalize(province.ProvinceName).includes("ho chi minh"));
if (!hcm) throw new Error("Ho Chi Minh province was not found in GHN master data");

const districts = await getMasterData(`/master-data/district?province_id=${hcm.ProvinceID}`);
const targets = [
  { key: "q1", district: "quan 1", ward: "ben nghe" },
  { key: "q7", district: "quan 7", ward: "tan hung" },
];

const presets = {};
for (const target of targets) {
  const district = districts.find((item) => normalize(item.DistrictName) === target.district);
  if (!district) throw new Error(`GHN district not found: ${target.district}`);
  const wards = await getMasterData(`/master-data/ward?district_id=${district.DistrictID}`);
  const ward = wards.find((item) => normalize(item.WardName).includes(target.ward));
  if (!ward) throw new Error(`GHN ward not found: ${target.ward}`);
  presets[target.key] = { districtId: district.DistrictID, wardCode: String(ward.WardCode) };
}

console.log(JSON.stringify(presets, null, 2));
