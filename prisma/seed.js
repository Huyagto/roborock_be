import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import PRODUCTS_JSON from "./products.json" with { type: "json" };

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("Missing DIRECT_URL or DATABASE_URL in .env");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const skuBaseCounters = {};

const PERMISSION_MODULES = {
  product: ["client-content", "Client content", 10],
  category: ["client-content", "Client content", 20],
  product_image: ["client-content", "Client content", 30],
  banner: ["client-content", "Client content", 40],
  video: ["client-content", "Client content", 50],
  page_section: ["client-content", "Client content", 60],
  analytics: ["analytics", "Analytics", 10],
  report: ["analytics", "Analytics", 20],
  user: ["system-admin", "System admin", 10],
  role: ["system-admin", "System admin", 20],
  permission: ["system-admin", "System admin", 30],
  system: ["system-admin", "System admin", 40],
  audit_log: ["system-admin", "System admin", 50],
  activity_log: ["system-admin", "System admin", 55],
  login_log: ["system-admin", "System admin", 56],
  error_log: ["system-admin", "System admin", 57],
  branch: ["operations", "Operations", 10],
  customer: ["operations", "Operations", 20],
  notification: ["operations", "Operations", 25],
  workflow: ["operations", "Operations", 30],
  online_order: ["operations", "Operations", 35],
  pos: ["pos", "POS", 10],
  pos_order: ["pos", "POS", 20],
  customer_ticket: ["service", "Service", 15],
  warranty: ["service", "Service", 20],
  appointment: ["service", "Service", 30],
  handover: ["service", "Service", 40],
  quality: ["service", "Service", 50],
  hr: ["hr", "HR", 10],
  shift: ["hr", "HR", 20],
  partner: ["business-development", "Business development", 10],
  marketing: ["business-development", "Business development", 20],
  contract: ["business-development", "Business development", 30],
  inventory: ["inventory", "Inventory", 10],
  inventory_history: ["inventory", "Inventory", 15],
  transfer: ["inventory", "Inventory", 17],
  procurement: ["inventory", "Inventory", 18],
  stocktake: ["inventory", "Inventory", 20],
  repair: ["service", "Service", 10],
};

function permissionCatalogItem([key, name], index) {
  const parts = key.split(".");
  const resource = parts[0];
  const action = parts[parts.length - 1] || "manage";
  const [moduleKey, moduleName, moduleSort] = PERMISSION_MODULES[resource] || ["general", "General", 999];

  return {
    key,
    name,
    moduleKey,
    moduleName,
    actionKey: action,
    sortOrder: moduleSort * 100 + index,
  };
}

const PERMISSIONS = [
  ["product.read", "View products"],
  ["product.create", "Create products"],
  ["product.update", "Update products"],
  ["product.delete", "Delete products"],
  ["category.read", "View categories"],
  ["category.create", "Create categories"],
  ["category.update", "Update categories"],
  ["category.delete", "Delete categories"],
  ["product_image.read", "View product images"],
  ["product_image.create", "Create product images"],
  ["product_image.update", "Update product images"],
  ["product_image.delete", "Delete product images"],
  ["banner.read", "View client banners"],
  ["banner.create", "Create client banners"],
  ["banner.update", "Update client banners"],
  ["banner.delete", "Delete client banners"],
  ["video.read", "View client videos"],
  ["video.create", "Create client videos"],
  ["video.update", "Update client videos"],
  ["video.delete", "Delete client videos"],
  ["page_section.read", "View client page sections"],
  ["page_section.update", "Update client page sections"],
  ["analytics.read", "View analytics"],
  ["report.branch.read", "View branch reports"],
  ["user.read", "View users"],
  ["user.create", "Create users"],
  ["user.update", "Update users"],
  ["user.status.update", "Lock or unlock users"],
  ["role.read", "View roles"],
  ["role.create", "Create roles"],
  ["role.update", "Update roles"],
  ["permission.read", "View permissions"],
  ["permission.update", "Update permissions"],
  ["permission.assign", "Assign permissions"],
  ["system.role.manage", "Manage system roles"],
  ["system.permission.manage", "Manage system permissions"],
  ["system.workflow.manage", "Manage system workflows"],
  ["system.audit.view", "View system audit"],
  ["audit_log.read", "View audit logs"],
  ["activity_log.read", "View activity logs"],
  ["login_log.read", "View login logs"],
  ["error_log.read", "View error logs"],
  ["system.setting.read", "View system settings"],
  ["branch.read", "View branches"],
  ["branch.create", "Create branches"],
  ["branch.update", "Update branches"],
  ["customer.read", "View customers"],
  ["customer.update", "Update customers"],
  ["notification.read", "View notifications"],
  ["notification.update", "Update notifications"],
  ["pos.sale.create", "Create POS sales"],
  ["pos.sale.read", "View POS sales"],
  ["pos.checkout.create", "Create POS checkout"],
  ["pos_order.update", "Update POS orders"],
  ["online_order.read", "View online orders"],
  ["online_order.update", "Update online orders"],
  ["customer_ticket.read", "View customer tickets"],
  ["customer_ticket.create", "Create customer tickets"],
  ["customer_ticket.update", "Update customer tickets"],
  ["inventory.read", "View inventory"],
  ["inventory_history.read", "View inventory history"],
  ["inventory.inbound.create", "Create inbound inventory"],
  ["inventory.outbound.create", "Create outbound inventory"],
  ["transfer.read", "View transfer requests"],
  ["transfer.create", "Create transfer requests"],
  ["transfer.update", "Update transfer requests"],
  ["procurement.read", "View procurement requests"],
  ["procurement.create", "Create procurement requests"],
  ["procurement.update", "Update procurement requests"],
  ["workflow.approve", "Approve workflow requests"],
  ["stocktake.read", "View stocktakes"],
  ["stocktake.create", "Create stocktakes"],
  ["stocktake.update", "Update stocktakes"],
  ["repair.read", "View repairs"],
  ["repair.create", "Create repair tickets"],
  ["repair.update", "Update repairs"],
  ["repair.diagnose", "Diagnose repairs"],
  ["repair.part.read", "View repair parts"],
  ["repair.media.read", "View repair evidence media"],
  ["repair.media.create", "Upload repair evidence media"],
  ["repair.media.delete", "Delete repair evidence media"],
  ["warranty.read", "View warranty cases"],
  ["warranty.create", "Create warranty cases"],
  ["appointment.read", "View service appointments"],
  ["handover.read", "View device handovers"],
  ["quality.read", "View quality checks"],
  ["hr.attendance.read", "View attendance"],
  ["hr.attendance.create", "Create attendance"],
  ["hr.attendance.update", "Update attendance"],
  ["hr.payroll.read", "View payroll"],
  ["hr.payroll.create", "Create payroll"],
  ["hr.payroll.update", "Update payroll"],
  ["hr.recruitment.read", "View recruitment"],
  ["hr.recruitment.create", "Create candidates"],
  ["hr.recruitment.update", "Update candidates"],
  ["shift.read", "View shifts"],
  ["shift.create", "Create shifts"],
  ["shift.update", "Update shifts"],
  ["shift.assign", "Assign shifts"],
  ["partner.read", "View partners"],
  ["marketing.campaign.read", "View campaigns"],
  ["marketing.lead.read", "View leads"],
  ["contract.read", "View contracts"],
];

const PRODUCT_MANAGER_PERMISSIONS = [
  "product.read",
  "product.create",
  "product.update",
  "product.delete",
  "category.read",
  "category.create",
  "category.update",
  "category.delete",
  "product_image.read",
  "product_image.create",
  "product_image.update",
  "product_image.delete",
  "banner.read",
  "banner.create",
  "banner.update",
  "banner.delete",
  "video.read",
  "video.create",
  "video.update",
  "video.delete",
  "page_section.read",
  "page_section.update",
  "analytics.read",
];

const STANDARD_ROLE_NAMES = [
  "CUSTOMER",
  "POS_STAFF",
  "CUSTOMER_SERVICE_STAFF",
  "WAREHOUSE_STAFF",
  "TECHNICAL_STAFF",
  "STORE_SUPERVISOR",
  "OPERATIONS_MANAGER",
  "PRODUCT_MANAGER",
  "HR_MANAGER",
  "BOD",
  "SYSTEM_ADMIN",
];

const LEGACY_ROLE_MAPPINGS = {
  ADMIN: "SYSTEM_ADMIN",
  STAFF: "POS_STAFF",
  STORE_MANAGER: "STORE_SUPERVISOR",
  WAREHOUSE_MANAGER: "WAREHOUSE_STAFF",
};

const ROLE_PERMISSION_KEYS = {
  SYSTEM_ADMIN: PERMISSIONS.map(([key]) => key),
  PRODUCT_MANAGER: PRODUCT_MANAGER_PERMISSIONS,
  POS_STAFF: [
    "customer.read",
    "customer.update",
    "inventory.read",
    "notification.read",
    "pos.sale.create",
    "pos.sale.read",
    "pos.checkout.create",
    "pos_order.update",
    "shift.read",
    "customer_ticket.create",
    "customer_ticket.read",
    "warranty.create",
    "warranty.read",
  ],
  WAREHOUSE_STAFF: [
    "inventory.read",
    "inventory_history.read",
    "inventory.inbound.create",
    "inventory.outbound.create",
    "notification.read",
    "repair.read",
    "procurement.read",
    "stocktake.read",
    "stocktake.create",
    "stocktake.update",
    "transfer.read",
    "transfer.create",
    "transfer.update",
  ],
  TECHNICAL_STAFF: [
    "appointment.read",
    "customer_ticket.read",
    "handover.read",
    "inventory.read",
    "notification.read",
    "quality.read",
    "repair.read",
    "repair.update",
    "repair.diagnose",
    "repair.media.read",
    "repair.media.create",
    "repair.media.delete",
    "repair.part.read",
    "warranty.read",
  ],
  CUSTOMER_SERVICE_STAFF: [
    "customer.read",
    "customer.update",
    "customer_ticket.read",
    "customer_ticket.create",
    "customer_ticket.update",
    "inventory.read",
    "notification.read",
    "online_order.read",
    "online_order.update",
    "repair.read",
    "warranty.create",
    "warranty.read",
  ],
  STORE_SUPERVISOR: [
    "analytics.read",
    "branch.read",
    "customer.read",
    "customer.update",
    "customer_ticket.read",
    "customer_ticket.update",
    "inventory.read",
    "inventory_history.read",
    "notification.read",
    "online_order.read",
    "online_order.update",
    "pos.sale.create",
    "pos.sale.read",
    "procurement.create",
    "procurement.read",
    "repair.create",
    "repair.read",
    "repair.update",
    "report.branch.read",
    "shift.assign",
    "shift.read",
    "shift.update",
    "stocktake.read",
    "transfer.create",
    "transfer.read",
    "user.read",
    "user.update",
    "workflow.approve",
  ],
  OPERATIONS_MANAGER: [
    "analytics.read",
    "audit_log.read",
    "branch.read",
    "customer.read",
    "notification.read",
    "inventory.read",
    "inventory_history.read",
    "inventory.inbound.create",
    "inventory.outbound.create",
    "procurement.create",
    "procurement.read",
    "procurement.update",
    "repair.read",
    "repair.update",
    "report.branch.read",
    "stocktake.read",
    "stocktake.create",
    "stocktake.update",
    "transfer.create",
    "transfer.read",
    "transfer.update",
    "workflow.approve",
  ],
  HR_MANAGER: [
    "audit_log.read",
    "branch.read",
    "hr.attendance.read",
    "hr.attendance.create",
    "hr.attendance.update",
    "hr.payroll.read",
    "hr.payroll.create",
    "hr.payroll.update",
    "hr.recruitment.read",
    "hr.recruitment.create",
    "hr.recruitment.update",
    "activity_log.read",
    "role.read",
    "shift.assign",
    "shift.create",
    "shift.read",
    "shift.update",
    "user.create",
    "user.read",
    "user.status.update",
    "user.update",
  ],
  BOD: [
    "analytics.read",
    "audit_log.read",
    "branch.read",
    "contract.read",
    "customer.read",
    "notification.read",
    "inventory.read",
    "inventory_history.read",
    "marketing.campaign.read",
    "marketing.lead.read",
    "partner.read",
    "procurement.create",
    "procurement.read",
    "procurement.update",
    "repair.read",
    "repair.update",
    "report.branch.read",
    "transfer.read",
    "workflow.approve",
  ],
};

function getCategorySlug(tags = []) {
  const categoryMapping = {
    "robot hút bụi": "robot-hut-bui",
    "q series": "robot-hut-bui",
    "qrevo series": "robot-hut-bui",
    "qrevo curv series": "robot-hut-bui",
    "saros series": "robot-hut-bui",
    "máy hút bụi": "may-hut-bui",
    "f25 series": "may-hut-bui",
    "h series": "may-hut-bui",
    "phụ kiện": "phu-kien",
    "dung dịch": "dung-dich",
  };

  const normalizedTags = (tags || []).map((tag) =>
    String(tag || "")
      .trim()
      .toLowerCase(),
  );
  for (const tag of normalizedTags) {
    if (categoryMapping[tag]) {
      return categoryMapping[tag];
    }
  }

  return "robot-hut-bui";
}

function slugToSku(product) {
  if (product.shopify_id) {
    return `RR-${product.shopify_id}`;
  }

  return (
    "RR-" +
    String(product.slug || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  ).toUpperCase();
}

function generateUniqueSku(product) {
  const baseSku = slugToSku(product);
  const count = skuBaseCounters[baseSku] || 0;
  const sku =
    count === 0
      ? baseSku
      : `${baseSku}-${count + 1}`.slice(0, 50).replace(/-+$/g, "");
  skuBaseCounters[baseSku] = count + 1;
  return sku;
}

async function main() {
  console.log("🌱 Seeding...");

  // ── Roles ──────────────────────────────────────────────
  await prisma.role.createMany({
    skipDuplicates: true,
    data: STANDARD_ROLE_NAMES.map((name) => ({ name })),
  });

  const roles = await prisma.role.findMany();
  const roleMap = {};
  roles.forEach((r) => (roleMap[r.name] = r.id));

  for (const [legacyRoleName, targetRoleName] of Object.entries(
    LEGACY_ROLE_MAPPINGS,
  )) {
    const legacyRoleId = roleMap[legacyRoleName];
    const targetRoleId = roleMap[targetRoleName];

    if (!legacyRoleId || !targetRoleId || legacyRoleId === targetRoleId) {
      continue;
    }

    await prisma.user.updateMany({
      where: { roleId: legacyRoleId },
      data: { roleId: targetRoleId },
    });
  }

  const standardRoleIds = roles
    .filter((role) => STANDARD_ROLE_NAMES.includes(role.name))
    .map((role) => role.id);

  if (standardRoleIds.length) {
    await prisma.rolePermission.deleteMany({
      where: {
        roleId: { notIn: standardRoleIds },
      },
    });
  }

  await prisma.role.deleteMany({
    where: {
      name: { notIn: STANDARD_ROLE_NAMES },
    },
  });

  const normalizedRoles = await prisma.role.findMany();
  Object.keys(roleMap).forEach((key) => delete roleMap[key]);
  normalizedRoles.forEach((role) => (roleMap[role.name] = role.id));

  // ── Permissions ───────────────────────────────────────
  await prisma.permission.createMany({
    skipDuplicates: true,
    data: PERMISSIONS.map(permissionCatalogItem),
  });

  for (const permission of PERMISSIONS.map(permissionCatalogItem)) {
    await prisma.permission.update({
      where: { key: permission.key },
      data: {
        name: permission.name,
        moduleKey: permission.moduleKey,
        moduleName: permission.moduleName,
        actionKey: permission.actionKey,
        sortOrder: permission.sortOrder,
      },
    });
  }

  const permissions = await prisma.permission.findMany();
  const permissionMap = {};
  permissions.forEach((permission) => (permissionMap[permission.key] = permission.id));

  await prisma.permission.deleteMany({
    where: {
      key: { in: ["bdo.read", "system_backup.read", "system_backup.create", "system_backup.restore"] },
    },
  });

  await prisma.rolePermission.deleteMany({
    where: {
      roleId: { in: Object.values(roleMap) },
    },
  });

  const rolePermissionRows = [];
  Object.entries(ROLE_PERMISSION_KEYS).forEach(([roleName, permissionKeys]) => {
    const roleId = roleMap[roleName];
    if (!roleId) return;

    permissionKeys.forEach((permissionKey) => {
      const permissionId = permissionMap[permissionKey];
      if (permissionId) {
        rolePermissionRows.push({ roleId, permissionId });
      }
    });
  });

  if (rolePermissionRows.length) {
    await prisma.rolePermission.createMany({
      skipDuplicates: true,
      data: rolePermissionRows,
    });
  }

  // ── Users ──────────────────────────────────────────────
  const password = await bcrypt.hash("123456", 10);

  const usersData = [
    { fullName: "System Admin", email: "admin@roborock.com", roleId: roleMap.SYSTEM_ADMIN },
    { fullName: "Product Manager", email: "pm@roborock.com", roleId: roleMap.PRODUCT_MANAGER },
    { fullName: "Operations Manager", email: "ops@roborock.com", roleId: roleMap.OPERATIONS_MANAGER },
    { fullName: "HR Manager", email: "hr@roborock.com", roleId: roleMap.HR_MANAGER },
    { fullName: "BOD Executive", email: "bod@roborock.com", roleId: roleMap.BOD },
    { fullName: "Store Supervisor Quan 1", email: "supervisor.q1@roborock.com", roleId: roleMap.STORE_SUPERVISOR },
    { fullName: "Store Supervisor Quan 7", email: "supervisor.q7@roborock.com", roleId: roleMap.STORE_SUPERVISOR },
    { fullName: "POS Staff Quan 1", email: "pos.q1@roborock.com", roleId: roleMap.POS_STAFF },
    { fullName: "POS Staff Quan 7", email: "pos.q7@roborock.com", roleId: roleMap.POS_STAFF },
    { fullName: "Customer Service Staff", email: "service@roborock.com", roleId: roleMap.CUSTOMER_SERVICE_STAFF },
    { fullName: "Warehouse Staff", email: "warehouse@roborock.com", roleId: roleMap.WAREHOUSE_STAFF },
    { fullName: "Technical Staff", email: "tech@roborock.com", roleId: roleMap.TECHNICAL_STAFF },
    { fullName: "Nguyen Van A", email: "customer1@gmail.com", roleId: roleMap.CUSTOMER },
    { fullName: "Tran Thi B", email: "customer2@gmail.com", roleId: roleMap.CUSTOMER },
  ];

  for (const u of usersData) {
    const existed = await prisma.user.findUnique({ where: { email: u.email } });
    if (!existed) {
      await prisma.user.create({ data: { ...u, password } });
      continue;
    }

    await prisma.user.update({
      where: { id: existed.id },
      data: {
        fullName: u.fullName,
        roleId: u.roleId,
        password: existed.password || password,
        deletedAt: null,
      },
    });
  }

  const userMap = {};
  const allUsers = await prisma.user.findMany({ include: { role: true } });
  allUsers.forEach((u) => (userMap[u.email] = u.id));

  // ── Branches ───────────────────────────────────────────
  await prisma.branch.createMany({
    skipDuplicates: true,
    data: [
      {
        name: "Chi Nhánh Quận 1",
        address: "123 Nguyễn Huệ, Q1, HCM",
        city: "Hồ Chí Minh",
        district: "Quận 1",
        latitude: 10.773615,
        longitude: 106.703051,
        phone: "0901234567",
        email: "q1@roborock.com",
        managerId: userMap["supervisor.q1@roborock.com"],
        status: "ACTIVE",
      },
      {
        name: "Chi Nhánh Quận 7",
        address: "456 Nguyễn Thị Thập, Q7, HCM",
        city: "Hồ Chí Minh",
        district: "Quận 7",
        latitude: 10.738021,
        longitude: 106.713173,
        phone: "0907654321",
        email: "q7@roborock.com",
        managerId: userMap["supervisor.q7@roborock.com"],
        status: "ACTIVE",
      },
    ],
  });

  // createMany(skipDuplicates) does not refresh existing demo rows.
  await Promise.all([
    prisma.branch.updateMany({
      where: { email: "q1@roborock.com" },
      data: { city: "Hồ Chí Minh", district: "Quận 1", latitude: 10.773615, longitude: 106.703051 },
    }),
    prisma.branch.updateMany({
      where: { email: "q7@roborock.com" },
      data: { city: "Hồ Chí Minh", district: "Quận 7", latitude: 10.738021, longitude: 106.713173 },
    }),
  ]);

  const branches = await prisma.branch.findMany();
  const branchMap = {};
  branches.forEach((b) => (branchMap[b.name] = b.id));
  const branchIdQ1 = branches.find(
    (branch) => branch.email === "q1@roborock.com",
  )?.id;
  const branchIdQ7 = branches.find(
    (branch) => branch.email === "q7@roborock.com",
  )?.id;

  // ── BranchStaffs ───────────────────────────────────────
  await prisma.branchStaff.createMany({
    skipDuplicates: true,
    data: [
      { branchId: branchIdQ1, staffId: userMap["supervisor.q1@roborock.com"] },
      { branchId: branchIdQ1, staffId: userMap["pos.q1@roborock.com"] },
      { branchId: branchIdQ1, staffId: userMap["service@roborock.com"] },
      { branchId: branchIdQ1, staffId: userMap["tech@roborock.com"] },
      { branchId: branchIdQ1, staffId: userMap["warehouse@roborock.com"] },
      { branchId: branchIdQ7, staffId: userMap["supervisor.q7@roborock.com"] },
      { branchId: branchIdQ7, staffId: userMap["pos.q7@roborock.com"] },
    ],
  });

  // ── Warehouses ─────────────────────────────────────────
  await prisma.warehouse.createMany({
    skipDuplicates: true,
    data: [
      {
        name: "Kho Chi Nhánh Quận 1",
        type: "BRANCH",
        branchId: branchMap["Chi Nhánh Quận 1"],
      },
      {
        name: "Kho Chi Nhánh Quận 7",
        type: "BRANCH",
        branchId: branchMap["Chi Nhánh Quận 7"],
      },
    ],
  });

  const warehouses = await prisma.warehouse.findMany();
  const warehouseMap = {};
  warehouses.forEach((w) => (warehouseMap[w.name] = w.id));

  // ── Categories ─────────────────────────────────────────
  await prisma.category.createMany({
    skipDuplicates: true,
    data: [
      { name: "Robot Hút Bụi", slug: "robot-hut-bui" },
      { name: "Máy Hút Bụi", slug: "may-hut-bui" },
      { name: "Phụ Kiện", slug: "phu-kien" },
      { name: "Dung Dịch", slug: "dung-dich" },
    ],
  });

  const categories = await prisma.category.findMany();
  const categoryMap = {};
  categories.forEach((c) => (categoryMap[c.slug] = c.id));

  await prisma.category.updateMany({
    where: { slug: "robot-hut-bui" },
    data: {
      imageUrl:
        "https://roborock.com.vn/cdn/shop/files/banner_saros_10.jpg?v=1741855003",
      heroImageUrl:
        "https://roborock.com.vn/cdn/shop/files/banner_saros_10.jpg?v=1741855003",
      heroAlt: "Robot hút bụi Roborock trong không gian gia đình",
    },
  });

  await prisma.category.updateMany({
    where: { slug: "may-hut-bui" },
    data: {
      imageUrl:
        "https://roborock.com.vn/cdn/shop/files/phu-kien-may-hut-bui_db1c38ba-717a-4627-a2ca-b677f8329edf.jpg?v=1745831037",
      heroImageUrl:
        "https://roborock.com.vn/cdn/shop/files/phu-kien-may-hut-bui_db1c38ba-717a-4627-a2ca-b677f8329edf.jpg?v=1745831037",
      heroAlt: "Máy hút bụi lau nhà Roborock trong không gian sống hiện đại",
    },
  });

  // ── Products ───────────────────────────────────────────
  const slugSkuMap = {};
  for (const product of PRODUCTS_JSON) {
    if (!product.slug) {
      continue;
    }

    if (!slugSkuMap[product.slug]) {
      slugSkuMap[product.slug] = generateUniqueSku(product);
    }
  }

  for (const product of PRODUCTS_JSON) {
    if (!product.slug) {
      continue;
    }

    const categorySlug = getCategorySlug(product.tags);
    const categoryId =
      categoryMap[categorySlug] || categoryMap["robot-hut-bui"];
    const existingProduct = await prisma.product.findUnique({
      where: { slug: product.slug },
    });
    if (existingProduct) {
      await prisma.product.update({
        where: { id: existingProduct.id },
        data: { categoryId },
      });
      continue;
    }

    const sku = slugSkuMap[product.slug];

    const images = Array.isArray(product.images)
      ? product.images.map((imageUrl, index) => ({
          imageUrl,
          sortOrder: index,
        }))
      : [];

    await prisma.product.create({
      data: {
        categoryId,
        name: product.title || "Untitled Product",
        slug: product.slug,
        sku,
        description: product.description || null,
        thumbnail: product.thumbnail || null,
        priceOnline: product.price ?? 0,
        pricePos: product.price ?? 0,
        weight: null,
        warrantyMonths: null,
        status: product.available === false ? "INACTIVE" : "ACTIVE",
        images: {
          create: images,
        },
      },
    });
  }

  const products = await prisma.product.findMany();
  const productMap = {};
  const productBySlugMap = {};
  products.forEach((p) => {
    productMap[p.sku] = p.id;
    productBySlugMap[p.slug] = p.id;
  });

  // ── Suppliers ──────────────────────────────────────────
  await prisma.supplier.createMany({
    skipDuplicates: true,
    data: [
      {
        name: "Roborock Vietnam",
        contactName: "Nguyen Van Supplier",
        phone: "0281234567",
        email: "supplier@roborock.vn",
        address: "789 Lê Văn Việt, Q9, HCM",
        status: "ACTIVE",
      },
      {
        name: "Tech Distribution Co.",
        contactName: "Tran Thi Dist",
        phone: "0289876543",
        email: "dist@techdist.vn",
        address: "321 Điện Biên Phủ, Q3, HCM",
        status: "ACTIVE",
      },
    ],
  });

  const suppliers = await prisma.supplier.findMany();
  const supplierMap = {};
  suppliers.forEach((s) => (supplierMap[s.name] = s.id));

  // ── Import Receipts (nhập kho chi nhánh) ────────────────────
  const importItems = PRODUCTS_JSON.map((product) => {
    const sku = slugSkuMap[product.slug];
    const productId = productBySlugMap[product.slug] || productMap[sku];
    if (!productId) {
      return null;
    }

    const price = Number(product.price || 0);
    return {
      productId,
      quantity: price >= 10000000 ? 30 : 100,
      importPrice: Number((price * 0.75).toFixed(2)),
    };
  }).filter(Boolean);

  const importReceipt = await prisma.importReceipt.create({
    data: {
      warehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
      supplierId: supplierMap["Roborock Vietnam"],
      createdBy: userMap["warehouse@roborock.com"],
      note: "Nhập hàng đợt 1",
      items: {
        create: importItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          importPrice: item.importPrice,
        })),
      },
    },
  });

  for (const item of importItems) {
    await prisma.inventory.upsert({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
          productId: item.productId,
        },
      },
      update: { availableQuantity: { increment: item.quantity } },
      create: {
        warehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
        productId: item.productId,
        availableQuantity: item.quantity,
      },
    });

    await prisma.inventoryTransaction.create({
      data: {
        warehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
        productId: item.productId,
        type: "GOODS_RECEIPT",
        quantity: item.quantity,
        importReceiptId: importReceipt.id,
        createdBy: userMap["warehouse@roborock.com"],
      },
    });
  }

  // ── Transfer (chuyển chi nhánh Q1 → chi nhánh Q7) ─────────
  const transferItems = importItems.slice(0, 20);

  const transfer = await prisma.transferRequest.create({
    data: {
      fromWarehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
      toWarehouseId: warehouseMap["Kho Chi Nhánh Quận 7"],
      requestedBy: userMap["warehouse@roborock.com"],
      approvedBy: userMap["ops@roborock.com"],
      receivedBy: userMap["supervisor.q7@roborock.com"],
      status: "COMPLETED",
      completedAt: new Date(),
      note: "Chuyển hàng từ chi nhánh Q1 sang chi nhánh Q7",
      items: {
        create: transferItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
      },
    },
  });

  for (const item of transferItems) {
    await prisma.inventory.update({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
          productId: item.productId,
        },
      },
      data: { availableQuantity: { decrement: item.quantity } },
    });

    await prisma.inventory.upsert({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: warehouseMap["Kho Chi Nhánh Quận 7"],
          productId: item.productId,
        },
      },
      update: { availableQuantity: { increment: item.quantity } },
      create: {
        warehouseId: warehouseMap["Kho Chi Nhánh Quận 7"],
        productId: item.productId,
        availableQuantity: item.quantity,
      },
    });

    await prisma.inventoryTransaction.createMany({
      data: [
        {
          warehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
          productId: item.productId,
          type: "TRANSFER_OUT",
          quantity: item.quantity,
          transferRequestId: transfer.id,
          createdBy: userMap["warehouse@roborock.com"],
        },
        {
          warehouseId: warehouseMap["Kho Chi Nhánh Quận 7"],
          productId: item.productId,
          type: "TRANSFER_IN",
          quantity: item.quantity,
          transferRequestId: transfer.id,
          createdBy: userMap["warehouse@roborock.com"],
        },
      ],
    });
  }

  console.log("✅ Seed completed!");
  console.log("📋 Test accounts (password: 123456):");
  console.log("   admin@roborock.com      -> SYSTEM_ADMIN");
  console.log("   pm@roborock.com         -> PRODUCT_MANAGER");
  console.log("   ops@roborock.com        -> OPERATIONS_MANAGER");
  console.log("   hr@roborock.com         -> HR_MANAGER");
  console.log("   bod@roborock.com        -> BOD");
  console.log("   supervisor.q1@roborock.com -> STORE_SUPERVISOR");
  console.log("   supervisor.q7@roborock.com -> STORE_SUPERVISOR");
  console.log("   pos.q1@roborock.com     -> POS_STAFF");
  console.log("   pos.q7@roborock.com     -> POS_STAFF");
  console.log("   service@roborock.com    -> CUSTOMER_SERVICE_STAFF");
  console.log("   warehouse@roborock.com  -> WAREHOUSE_STAFF");
  console.log("   tech@roborock.com       -> TECHNICAL_STAFF");
  console.log("   customer1@gmail.com     -> CUSTOMER");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
