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
  product: ["client-content", "Nội dung client", 10],
  category: ["client-content", "Nội dung client", 20],
  product_image: ["client-content", "Nội dung client", 30],
  banner: ["client-content", "Nội dung client", 40],
  video: ["client-content", "Nội dung client", 50],
  page_section: ["client-content", "Nội dung client", 60],
  analytics: ["analytics", "Phân tích", 10],
  user: ["system-admin", "Quản trị hệ thống", 10],
  role: ["system-admin", "Quản trị hệ thống", 20],
  permission: ["system-admin", "Quản trị hệ thống", 30],
  system: ["system-admin", "Quản trị hệ thống", 40],
  audit_log: ["system-admin", "Quản trị hệ thống", 50],
  pos: ["pos", "POS", 10],
  inventory: ["inventory", "Kho vận", 10],
  stocktake: ["inventory", "Kho vận", 20],
  repair: ["service", "Bảo hành sửa chữa", 10],
};

function permissionCatalogItem([key, name], index) {
  const [resource, action = "manage"] = key.split(".");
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
  ["user.read", "View users"],
  ["user.update", "Update users"],
  ["role.read", "View roles"],
  ["role.update", "Update roles"],
  ["permission.assign", "Assign permissions"],
  ["system.role.manage", "Manage system roles"],
  ["system.permission.manage", "Manage system permissions"],
  ["system.workflow.manage", "Manage system workflows"],
  ["system.audit.view", "View system audit"],
  ["audit_log.read", "View audit logs"],
  ["system.setting.read", "View system settings"],
  ["pos.sale.create", "Create POS sales"],
  ["pos.checkout.create", "Create POS checkout"],
  ["inventory.read", "View inventory"],
  ["inventory.inbound.create", "Create inbound inventory"],
  ["inventory.outbound.create", "Create outbound inventory"],
  ["stocktake.read", "View stocktakes"],
  ["repair.read", "View repairs"],
  ["repair.update", "Update repairs"],
  ["repair.part.read", "View repair parts"],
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

const ROLE_PERMISSION_KEYS = {
  ADMIN: PERMISSIONS.map(([key]) => key),
  SYSTEM_ADMIN: PERMISSIONS.map(([key]) => key),
  PRODUCT_MANAGER: PRODUCT_MANAGER_PERMISSIONS,
  POS_STAFF: ["pos.sale.create", "pos.checkout.create"],
  WAREHOUSE_STAFF: ["inventory.read", "inventory.inbound.create", "inventory.outbound.create", "stocktake.read"],
  WAREHOUSE_MANAGER: ["inventory.read", "inventory.inbound.create", "inventory.outbound.create", "stocktake.read"],
  TECHNICAL_STAFF: ["repair.read", "repair.update", "repair.part.read"],
  CUSTOMER_SERVICE_STAFF: ["repair.read"],
  HR_MANAGER: ["user.read", "user.update"],
  BOD: ["analytics.read", "audit_log.read"],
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

  const normalizedTags = (tags || []).map((tag) => String(tag || "").trim().toLowerCase());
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
  const sku = count === 0 ? baseSku : `${baseSku}-${count + 1}`.slice(0, 50).replace(/-+$/g, "");
  skuBaseCounters[baseSku] = count + 1;
  return sku;
}

async function main() {
  console.log("🌱 Seeding...");

  // ── Roles ──────────────────────────────────────────────
  await prisma.role.createMany({
    skipDuplicates: true,
    data: [
      { name: "ADMIN" },
      { name: "SYSTEM_ADMIN" },
      { name: "BOD" },
      { name: "OPERATIONS_MANAGER" },
      { name: "PRODUCT_MANAGER" },
      { name: "HR_MANAGER" },
      { name: "STORE_SUPERVISOR" },
      { name: "POS_STAFF" },
      { name: "CUSTOMER_SERVICE_STAFF" },
      { name: "WAREHOUSE_STAFF" },
      { name: "TECHNICAL_STAFF" },
      { name: "WAREHOUSE_MANAGER" },
      { name: "STORE_MANAGER" },
      { name: "STAFF" },
      { name: "CUSTOMER" },
    ],
  });

  const roles = await prisma.role.findMany();
  const roleMap = {};
  roles.forEach((r) => (roleMap[r.name] = r.id));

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
    { fullName: "System Admin",       email: "admin@roborock.com",     roleId: roleMap.SYSTEM_ADMIN },
    { fullName: "Product Manager",    email: "pm@roborock.com",        roleId: roleMap.PRODUCT_MANAGER },
    { fullName: "Warehouse Manager",  email: "warehouse@roborock.com", roleId: roleMap.WAREHOUSE_MANAGER },
    { fullName: "Store Manager Q1",   email: "store.q1@roborock.com",  roleId: roleMap.STORE_MANAGER },
    { fullName: "Store Manager Q7",   email: "store.q7@roborock.com",  roleId: roleMap.STORE_MANAGER },
    { fullName: "Quan 7",             email: "Q7@roborock.com",        roleId: roleMap.STAFF },
    { fullName: "Quan 1",             email: "Q1@roborock.com",        roleId: roleMap.STAFF },
    { fullName: "Staff POS 2",        email: "staff2@roborock.com",    roleId: roleMap.STAFF },
    { fullName: "Nguyen Van A",       email: "customer1@gmail.com",    roleId: roleMap.CUSTOMER },
    { fullName: "Tran Thi B",         email: "customer2@gmail.com",    roleId: roleMap.CUSTOMER },
  ];

  for (const u of usersData) {
    const existed = await prisma.user.findUnique({ where: { email: u.email } });
    if (!existed) {
      await prisma.user.create({ data: { ...u, password } });
    }
  }

  const userMap = {};
  const allUsers = await prisma.user.findMany({ include: { role: true } });
  allUsers.forEach((u) => (userMap[u.email] = u.id));

  // ── Branches ───────────────────────────────────────────
  await prisma.branch.createMany({
    skipDuplicates: true,
    data: [
      {
        name:      "Chi Nhánh Quận 1",
        address:   "123 Nguyễn Huệ, Q1, HCM",
        phone:     "0901234567",
        email:     "q1@roborock.com",
        managerId: userMap["store.q1@roborock.com"],
        status:    "ACTIVE",
      },
      {
        name:      "Chi Nhánh Quận 7",
        address:   "456 Nguyễn Thị Thập, Q7, HCM",
        phone:     "0907654321",
        email:     "q7@roborock.com",
        managerId: userMap["store.q7@roborock.com"],
        status:    "ACTIVE",
      },
    ],
  });

  const branches = await prisma.branch.findMany();
  const branchMap = {};
  branches.forEach((b) => (branchMap[b.name] = b.id));

  // ── BranchStaffs ───────────────────────────────────────
  await prisma.branchStaff.createMany({
    skipDuplicates: true,
    data: [
      { branchId: branchMap["Chi Nhánh Quận 1"], staffId: userMap["Q1@roborock.com"] },
      { branchId: branchMap["Chi Nhánh Quận 7"], staffId: userMap["Q7@roborock.com"] },
    ],
  });

  // ── Warehouses ─────────────────────────────────────────
  await prisma.warehouse.createMany({
    skipDuplicates: true,
    data: [
      { name: "Kho Chi Nhánh Quận 1",  type: "BRANCH", branchId: branchMap["Chi Nhánh Quận 1"] },
      { name: "Kho Chi Nhánh Quận 7",  type: "BRANCH", branchId: branchMap["Chi Nhánh Quận 7"] },
    ],
  });

  const warehouses = await prisma.warehouse.findMany();
  const warehouseMap = {};
  warehouses.forEach((w) => (warehouseMap[w.name] = w.id));

  // ── Categories ─────────────────────────────────────────
  await prisma.category.createMany({
    skipDuplicates: true,
    data: [
      { name: "Robot Hút Bụi",  slug: "robot-hut-bui" },
      { name: "Phụ Kiện",       slug: "phu-kien" },
      { name: "Dung Dịch",      slug: "dung-dich" },
    ],
  });

  const categories = await prisma.category.findMany();
  const categoryMap = {};
  categories.forEach((c) => (categoryMap[c.slug] = c.id));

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

    const existingProduct = await prisma.product.findUnique({ where: { slug: product.slug } });
    if (existingProduct) {
      continue;
    }

    const categorySlug = getCategorySlug(product.tags);
    const categoryId = categoryMap[categorySlug] || categoryMap["robot-hut-bui"];
    const sku = slugSkuMap[product.slug];

    const images = Array.isArray(product.images)
      ? product.images.map((imageUrl, index) => ({ imageUrl, sortOrder: index }))
      : [];

    await prisma.product.create({
      data: {
        categoryId,
        name:           product.title || "Untitled Product",
        slug:           product.slug,
        sku,
        description:    product.description || null,
        thumbnail:      product.thumbnail || null,
        priceOnline:    product.price ?? 0,
        pricePos:       product.price ?? 0,
        weight:         null,
        warrantyMonths: null,
        status:         product.available === false ? "INACTIVE" : "ACTIVE",
        images: {
          create: images,
        },
      },
    });
  }

  const products = await prisma.product.findMany();
  const productMap = {};
  products.forEach((p) => (productMap[p.sku] = p.id));

  // ── Suppliers ──────────────────────────────────────────
  await prisma.supplier.createMany({
    skipDuplicates: true,
    data: [
      {
        name:        "Roborock Vietnam",
        contactName: "Nguyen Van Supplier",
        phone:       "0281234567",
        email:       "supplier@roborock.vn",
        address:     "789 Lê Văn Việt, Q9, HCM",
        status:      "ACTIVE",
      },
      {
        name:        "Tech Distribution Co.",
        contactName: "Tran Thi Dist",
        phone:       "0289876543",
        email:       "dist@techdist.vn",
        address:     "321 Điện Biên Phủ, Q3, HCM",
        status:      "ACTIVE",
      },
    ],
  });

  const suppliers = await prisma.supplier.findMany();
  const supplierMap = {};
  suppliers.forEach((s) => (supplierMap[s.name] = s.id));

  // ── Import Receipts (nhập kho chi nhánh) ────────────────────
  const importItems = PRODUCTS_JSON.map((product) => {
    const sku = slugSkuMap[product.slug];
    const productId = productMap[sku];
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
      supplierId:  supplierMap["Roborock Vietnam"],
      createdBy:   userMap["warehouse@roborock.com"],
      note:        "Nhập hàng đợt 1",
      items: {
        create: importItems.map((item) => ({
          productId:   item.productId,
          quantity:    item.quantity,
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
          productId:   item.productId,
        },
      },
      update: { availableQuantity: { increment: item.quantity } },
      create: {
        warehouseId:       warehouseMap["Kho Chi Nhánh Quận 1"],
        productId:         item.productId,
        availableQuantity: item.quantity,
      },
    });

    await prisma.inventoryTransaction.create({
      data: {
        warehouseId:      warehouseMap["Kho Chi Nhánh Quận 1"],
        productId:        item.productId,
        type:             "GOODS_RECEIPT",
        quantity:         item.quantity,
        importReceiptId:  importReceipt.id,
        createdBy:        userMap["warehouse@roborock.com"],
      },
    });
  }

  // ── Transfer (chuyển chi nhánh Q1 → chi nhánh Q7) ─────────
  const transferItems = importItems.slice(0, 20);

  const transfer = await prisma.transferRequest.create({
    data: {
      fromWarehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
      toWarehouseId:   warehouseMap["Kho Chi Nhánh Quận 7"],
      requestedBy:     userMap["warehouse@roborock.com"],
      approvedBy:      userMap["admin@roborock.com"],
      receivedBy:      userMap["store.q7@roborock.com"],
      status:          "COMPLETED",
      completedAt:     new Date(),
      note:            "Chuyển hàng từ chi nhánh Q1 sang chi nhánh Q7",
      items: {
        create: transferItems.map((item) => ({
          productId: item.productId,
          quantity:  item.quantity,
        })),
      },
    },
  });

  for (const item of transferItems) {
    await prisma.inventory.update({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: warehouseMap["Kho Chi Nhánh Quận 1"],
          productId:   item.productId,
        },
      },
      data: { availableQuantity: { decrement: item.quantity } },
    });

    await prisma.inventory.upsert({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: warehouseMap["Kho Chi Nhánh Quận 7"],
          productId:   item.productId,
        },
      },
      update: { availableQuantity: { increment: item.quantity } },
      create: {
        warehouseId:       warehouseMap["Kho Chi Nhánh Quận 7"],
        productId:         item.productId,
        availableQuantity: item.quantity,
      },
    });

    await prisma.inventoryTransaction.createMany({
      data: [
        {
          warehouseId:       warehouseMap["Kho Chi Nhánh Quận 1"],
          productId:         item.productId,
          type:              "TRANSFER_OUT",
          quantity:          item.quantity,
          transferRequestId: transfer.id,
          createdBy:         userMap["warehouse@roborock.com"],
        },
        {
          warehouseId:       warehouseMap["Kho Chi Nhánh Quận 7"],
          productId:         item.productId,
          type:              "TRANSFER_IN",
          quantity:          item.quantity,
          transferRequestId: transfer.id,
          createdBy:         userMap["warehouse@roborock.com"],
        },
      ],
    });
  }

  console.log("✅ Seed completed!");
  console.log("📋 Test accounts (password: 123456):");
  console.log("   admin@roborock.com      → SYSTEM_ADMIN");
  console.log("   pm@roborock.com         → PRODUCT_MANAGER");
  console.log("   warehouse@roborock.com  → WAREHOUSE_MANAGER");
  console.log("   store.q1@roborock.com   → STORE_MANAGER");
  console.log("   staff1@roborock.com     → STAFF");
  console.log("   customer1@gmail.com     → CUSTOMER");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

