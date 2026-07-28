import {
  LEVEL_1_ROLE_VALUES,
  ROLES,
  STANDARD_ROLE_ORDER,
} from "@/shared/constants/roles.js";

const ROLE_META = {
  [ROLES.SYSTEM_ADMIN]: { category: "system", label: "System", level: 5 },
  [ROLES.BOD]: { category: "executive", label: "Executive", level: 4 },
  [ROLES.PRODUCT_MANAGER]: { category: "manager", label: "Manager", level: 3 },
  [ROLES.OPERATIONS_MANAGER]: { category: "manager", label: "Manager", level: 3 },
  [ROLES.STORE_SUPERVISOR]: { category: "supervisor", label: "Supervisor", level: 2 },
  [ROLES.POS_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.CUSTOMER_SERVICE_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.TECHNICAL_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.WAREHOUSE_STAFF]: { category: "staff", label: "Staff", level: 1 },
  [ROLES.CUSTOMER]: { category: "customer", label: "Customer", level: 0 },
};

const ROLE_ORDER_MAP = STANDARD_ROLE_ORDER.reduce((map, roleName, index) => {
  map[roleName] = index;
  return map;
}, {});

const REMOVED_ROLE_NAMES = new Set(["HR_MANAGER"]);
const REMOVED_PERMISSION_PREFIXES = ["hr."];

function permissionDto(permission) {
  const [resource, action = "manage"] = permission.key.split(".");

  return {
    id: permission.id,
    code: permission.key,
    key: permission.key,
    resource,
    action,
    moduleKey: permission.moduleKey || resource,
    moduleName: permission.moduleName || resource,
    actionKey: permission.actionKey || action,
    sortOrder: permission.sortOrder || 0,
    name: permission.name,
    description: permission.description,
  };
}

function roleDto(role) {
  const meta = ROLE_META[role.name] || { category: "custom", label: "Custom", level: 0 };

  return {
    id: role.id,
    name: role.name,
    category: meta.category,
    level: meta.level,
    roleGroupLabel: meta.label,
    sortOrder: ROLE_ORDER_MAP[role.name] ?? 999,
    permissions: (role.permissions || []).map((item) => permissionDto(item.permission)),
  };
}

function userDto(user) {
  const assignedBranches = (user.branchStaffs || []).map((item) => branchLiteDto(item.branch)).filter(Boolean);
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    status: user.status,
    role: user.role,
    branches: isBranchScopedStaffRole(user.role?.name) ? assignedBranches.slice(0, 1) : assignedBranches,
  };
}

function isBranchScopedStaffRole(roleName) {
  return [...LEVEL_1_ROLE_VALUES, ROLES.STORE_SUPERVISOR].includes(roleName);
}


function normalizeBranchText(value) {
  if (typeof value !== "string") return value;

  return value
    .replaceAll("Chi Nh?nh", "Chi Nhánh")
    .replaceAll("Kho Chi Nh?nh", "Kho Chi Nhánh")
    .replaceAll("T?n H?ng", "Tân Hưng")
    .replaceAll("B?n Nghé", "Bến Nghé")
    .replaceAll("Ph??ng", "Phường")
    .replaceAll("Th?nh ph?", "Thành phố")
    .replaceAll("H? Ch? Minh", "Hồ Chí Minh")
    .replaceAll("Nguy?n", "Nguyễn")
    .replaceAll("Th?", "Thị");
}

function branchLiteDto(branch) {
  if (!branch) return null;

  return {
    ...branch,
    name: normalizeBranchText(branch.name),
    address: normalizeBranchText(branch.address),
    city: normalizeBranchText(branch.city),
    district: normalizeBranchText(branch.district),
  };
}

function isRemovedRole(roleName) {
  return REMOVED_ROLE_NAMES.has(String(roleName || "").trim().toUpperCase());
}

function isRemovedPermission(key) {
  return REMOVED_PERMISSION_PREFIXES.some((prefix) => String(key || "").startsWith(prefix));
}

function auditLogDto(log) {
  return {
    id: String(log.id),
    module: log.module,
    action: log.action,
    description: log.description,
    oldValue: log.oldValue,
    newValue: log.newValue,
    ipAddress: log.ipAddress,
    createdAt: log.createdAt,
    user: log.user
      ? {
          id: log.user.id,
          fullName: log.user.fullName,
          email: log.user.email,
        }
      : null,
  };
}

function branchDto(branch) {
  const normalizedBranch = branchLiteDto(branch);

  return {
    id: normalizedBranch.id,
    name: normalizedBranch.name,
    address: normalizedBranch.address,
    city: normalizedBranch.city,
    district: normalizedBranch.district,
    phone: normalizedBranch.phone,
    email: normalizedBranch.email,
    openingHours: normalizedBranch.openingHours,
    zaloUrl: normalizedBranch.zaloUrl,
    mapEmbedUrl: normalizedBranch.mapEmbedUrl,
    storeType: normalizedBranch.storeType,
    sortOrder: normalizedBranch.sortOrder,
    status: normalizedBranch.status,
    latitude: normalizedBranch.latitude == null ? null : Number(normalizedBranch.latitude),
    longitude: normalizedBranch.longitude == null ? null : Number(normalizedBranch.longitude),
    manager: normalizedBranch.manager
      ? {
          id: normalizedBranch.manager.id,
          fullName: normalizedBranch.manager.fullName,
          email: normalizedBranch.manager.email,
        }
      : null,
    warehouses: (normalizedBranch.warehouses || []).map((warehouse) => ({
      id: warehouse.id,
      name: normalizeBranchText(warehouse.name),
      type: warehouse.type,
    })),
    createdAt: normalizedBranch.createdAt,
    updatedAt: normalizedBranch.updatedAt,
  };
}

function loginLogDto(item) {
  const now = Date.now();
  let status = "ACTIVE";
  if (item.revokedAt) status = "REVOKED";
  else if (new Date(item.expiresAt).getTime() <= now) status = "EXPIRED";

  return {
    id: String(item.id),
    status,
    userAgent: item.userAgent,
    ipAddress: item.ipAddress,
    createdAt: item.createdAt,
    revokedAt: item.revokedAt,
    expiresAt: item.expiresAt,
    user: item.user
      ? {
          id: item.user.id,
          fullName: item.user.fullName,
          email: item.user.email,
          role: item.user.role,
        }
      : null,
  };
}

function normalizeOptionalString(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed || null;
}

function branchPayloadDto(payload = {}) {
  const data = {};
  if (Object.hasOwn(payload, "name")) data.name = payload.name?.trim();
  if (Object.hasOwn(payload, "address")) data.address = payload.address?.trim();
  ["city", "district", "phone", "email", "openingHours", "zaloUrl", "mapEmbedUrl"].forEach((field) => {
    if (Object.hasOwn(payload, field)) data[field] = normalizeOptionalString(payload[field]);
  });
  if (Object.hasOwn(payload, "storeType")) data.storeType = payload.storeType;
  if (Object.hasOwn(payload, "sortOrder")) data.sortOrder = payload.sortOrder;
  if (Object.hasOwn(payload, "managerId")) data.managerId = payload.managerId ? Number(payload.managerId) : null;
  if (Object.hasOwn(payload, "status")) data.status = payload.status;
  if (Object.hasOwn(payload, "latitude")) data.latitude = payload.latitude == null ? null : Number(payload.latitude);
  if (Object.hasOwn(payload, "longitude")) data.longitude = payload.longitude == null ? null : Number(payload.longitude);
  return data;
}

export {
  auditLogDto,
  branchDto,
  branchLiteDto,
  branchPayloadDto,
  isBranchScopedStaffRole,
  isRemovedPermission,
  isRemovedRole,
  loginLogDto,
  permissionDto,
  roleDto,
  userDto,
};
