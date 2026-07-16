import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
const seedMediaManifestPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "seed-media.manifest.json");
const seedMediaManifest = loadSeedMediaManifest();

const skuBaseCounters = {};

function loadSeedMediaManifest() {
  try {
    const manifestText = fs.readFileSync(seedMediaManifestPath, "utf8");
    return JSON.parse(manifestText);
  } catch {
    return {};
  }
}

function resolveSeedMediaUrl(value) {
  if (typeof value !== "string") return value;
  return seedMediaManifest[value]?.cloudinaryUrl || value;
}

function resolveSeedMediaDeep(value) {
  if (Array.isArray(value)) {
    return value.map((item) => resolveSeedMediaDeep(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, resolveSeedMediaDeep(entry)]),
    );
  }

  return resolveSeedMediaUrl(value);
}

function requireId(value, label) {
  if (value === undefined || value === null) {
    throw new Error(`Missing required seed id: ${label}`);
  }

  return value;
}

async function upsertBranchByEmail(data) {
  const existing = await prisma.branch.findFirst({
    where: { email: data.email },
    select: { id: true },
  });

  if (existing) {
    return prisma.branch.update({
      where: { id: existing.id },
      data,
    });
  }

  return prisma.branch.create({ data });
}

async function upsertSupplierByIdentity(data) {
  const existing = await prisma.supplier.findFirst({
    where: {
      OR: [
        data.email ? { email: data.email } : undefined,
        data.name ? { name: data.name } : undefined,
      ].filter(Boolean),
    },
    select: { id: true },
  });

  if (existing) {
    return prisma.supplier.update({
      where: { id: existing.id },
      data,
    });
  }

  return prisma.supplier.create({ data });
}

async function upsertProductImageByUrl(productId, image) {
  const existing = await prisma.productImage.findFirst({
    where: {
      productId,
      imageUrl: image.imageUrl,
    },
    select: { id: true },
  });

  const data = {
    productId,
    imageUrl: image.imageUrl,
    alt: image.alt,
    role: image.role,
    isPrimary: image.isPrimary,
    sortOrder: image.sortOrder,
    deletedAt: null,
  };

  if (existing) {
    return prisma.productImage.update({
      where: { id: existing.id },
      data,
    });
  }

  return prisma.productImage.create({ data });
}

async function upsertSectionMedia(sectionId, item, index = 0) {
  const existing = await prisma.sectionMedia.findFirst({
    where: {
      sectionId,
      role: item.role,
      url: item.url,
    },
    select: { id: true },
  });

  const data = {
    sectionId,
    role: item.role,
    mediaType: item.mediaType || "IMAGE",
    url: item.url,
    posterUrl: item.posterUrl || null,
    alt: item.alt || null,
    sortOrder: Number(item.sortOrder ?? index),
  };

  if (existing) {
    return prisma.sectionMedia.update({
      where: { id: existing.id },
      data,
    });
  }

  return prisma.sectionMedia.create({ data });
}

async function upsertSectionItem(sectionId, item, index = 0) {
  const itemKey = item.itemKey || `seed-item-${index}`;
  const existing = await prisma.sectionItem.findFirst({
    where: {
      sectionId,
      itemKey,
    },
    select: { id: true },
  });

  const data = {
    sectionId,
    itemKey,
    title: item.title || null,
    subtitle: item.subtitle || null,
    body: item.body || null,
    excerpt: item.excerpt || null,
    href: item.href || null,
    badge: item.badge || null,
    badgeColor: item.badgeColor || null,
    imageUrl: item.imageUrl || null,
    thumbUrl: item.thumbUrl || null,
    alt: item.alt || null,
    xPosition: item.xPosition || null,
    yPosition: item.yPosition || null,
    metadata: item.metadata || null,
    sortOrder: Number(item.sortOrder ?? index),
    isActive: item.isActive ?? true,
  };

  if (existing) {
    return prisma.sectionItem.update({
      where: { id: existing.id },
      data,
    });
  }

  return prisma.sectionItem.create({ data });
}

async function ensureInventoryMinimum({ warehouseId, productId, targetQuantity }) {
  const current = await prisma.inventory.findUnique({
    where: {
      uq_inventories_wh_prod: {
        warehouseId,
        productId,
      },
    },
    select: { availableQuantity: true },
  });

  if (!current) {
    return prisma.inventory.create({
      data: {
        warehouseId,
        productId,
        availableQuantity: targetQuantity,
      },
    });
  }

  if (Number(current.availableQuantity || 0) < targetQuantity) {
    return prisma.inventory.update({
      where: {
        uq_inventories_wh_prod: {
          warehouseId,
          productId,
        },
      },
      data: { availableQuantity: targetQuantity },
    });
  }

  return current;
}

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
  handover: ["service", "Service", 40],
  quality: ["service", "Service", 50],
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

function buildProductShortDescription(description) {
  const value = String(description || "").trim();
  if (!value) return null;
  return value.length > 480 ? `${value.slice(0, 477).trim()}...` : value;
}

function orderDateOffset(daysAgo) {
  const value = new Date();
  value.setDate(value.getDate() - daysAgo);
  return value;
}

function buildSeedProductImages(product) {
  if (!Array.isArray(product?.images)) return [];

  return product.images
    .filter(Boolean)
    .map((imageUrl, index) => ({
      imageUrl: resolveSeedMediaUrl(imageUrl),
      alt: `${product.title || product.slug || "Roborock"} - ảnh ${index + 1}`,
      role: index === 0 ? "HERO" : "DETAIL",
      isPrimary: index === 0,
      sortOrder: index,
    }));
}

function buildSeedProductVariants(product) {
  if (!Array.isArray(product?.variants)) return [];

  const normalizeVariantSku = (value, index) => {
    const raw = String(value || "").trim();
    if (!raw) return `${product.slug}-variant-${index + 1}`.slice(0, 80);
    if (raw.startsWith(`${product.slug}-`)) return raw.slice(0, 80);
    return `${product.slug}-${raw}`.slice(0, 80);
  };

  return product.variants
    .filter((variant) => variant && (variant.name || variant.sku || variant.colorName))
    .map((variant, index) => ({
      name: variant.name || null,
      sku: normalizeVariantSku(variant.sku, index),
      colorName: variant.colorName || null,
      colorHex: variant.colorHex || null,
      thumbnail: resolveSeedMediaUrl(variant.thumbnail || null),
      priceOnline: Number(variant.priceOnline ?? product.price ?? 0),
      pricePos: Number(variant.pricePos ?? product.price ?? 0),
      sortOrder: Number(variant.sortOrder ?? index),
      status: variant.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
    }));
}

async function upsertStructuredPageSection(pageId, definition) {
  const normalizedDefinition = resolveSeedMediaDeep(definition);
  const section = await prisma.pageSection.upsert({
    where: {
      uq_page_section_key: {
        pageId,
        sectionKey: normalizedDefinition.sectionKey,
      },
    },
    update: {
      eyebrow: normalizedDefinition.eyebrow || null,
      title: normalizedDefinition.title || null,
      subtitle: normalizedDefinition.subtitle || null,
      description: normalizedDefinition.description || null,
      ctaLabel: normalizedDefinition.ctaLabel || null,
      ctaHref: normalizedDefinition.ctaHref || null,
      sortOrder: Number(normalizedDefinition.sortOrder || 0),
      isActive: true,
    },
    create: {
      pageId,
      sectionKey: normalizedDefinition.sectionKey,
      eyebrow: normalizedDefinition.eyebrow || null,
      title: normalizedDefinition.title || null,
      subtitle: normalizedDefinition.subtitle || null,
      description: normalizedDefinition.description || null,
      ctaLabel: normalizedDefinition.ctaLabel || null,
      ctaHref: normalizedDefinition.ctaHref || null,
      sortOrder: Number(normalizedDefinition.sortOrder || 0),
      isActive: true,
    },
    select: { id: true },
  });

  if (Array.isArray(normalizedDefinition.media) && normalizedDefinition.media.length) {
    for (const [index, item] of normalizedDefinition.media.entries()) {
      await upsertSectionMedia(section.id, item, index);
    }
  }

  if (Array.isArray(normalizedDefinition.items) && normalizedDefinition.items.length) {
    for (const [index, item] of normalizedDefinition.items.entries()) {
      await upsertSectionItem(section.id, item, index);
    }
  }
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
  ["cart.read", "View own shopping cart"],
  ["cart.update", "Manage own shopping cart"],
  ["profile.read", "View own delivery profiles"],
  ["profile.update", "Manage own delivery profiles"],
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
  ["stock_shortage.read", "View stock shortage requests"],
  ["stock_shortage.create", "Create stock shortage requests"],
  ["stock_shortage.store_approve", "Approve branch stock shortages"],
  ["stock_shortage.ops_review", "Source stock across branches"],
  ["purchase_order.read", "View purchase orders"],
  ["purchase_order.send", "Send purchase orders to suppliers"],
  ["purchase_order.confirm", "Record supplier purchase-order responses"],
  ["goods_receipt.read", "View supplier goods receipts"],
  ["goods_receipt.create", "Create supplier goods receipts"],
  ["goods_receipt.count", "Count received supplier goods"],
  ["goods_receipt.qc", "Inspect received supplier goods"],
  ["goods_receipt.post", "Post accepted supplier goods to inventory"],
  ["after_sales.read", "View after-sales cases"],
  ["after_sales.create", "Create after-sales cases"],
  ["after_sales.service_review", "Review after-sales requests"],
  ["after_sales.receive", "Receive after-sales products"],
  ["after_sales.diagnose", "Diagnose and repair after-sales products"],
  ["after_sales.approve", "Approve after-sales resolutions"],
  ["after_sales.refund", "Process sandbox after-sales refunds"],
  ["after_sales.exception_approve", "Approve exceptional return and refund cases"],
  ["complaint.create_self", "Create own complaint"],
  ["complaint.read", "View complaint tickets"],
  ["complaint.review", "Review complaint tickets"],
  ["complaint.resolve", "Resolve complaint tickets"],
  ["warranty.create_self", "Create own warranty request"],
  ["warranty.read_self", "View own warranty requests"],
  ["warranty.supplier_consent", "Confirm supplier return for own product"],
  ["warranty.receive", "Receive warranty products"],
  ["warranty.inspect", "Inspect warranty products"],
  ["warranty.replacement_approve", "Approve warranty replacement"],
  ["warranty.replacement_issue", "Issue warranty replacement inventory"],
  ["warranty.supplier_dispatch", "Dispatch warranty products to supplier"],
  ["supplier_return.read", "View supplier return cases"],
  ["supplier_return.create", "Create supplier return cases"],
  ["supplier_return.store_approve", "Approve branch supplier return requests"],
  ["supplier_return.ops_review", "Review supplier return cases"],
  ["supplier_return.bod_approve", "Approve supplier returns"],
  ["supplier_return.ship", "Pack and ship supplier returns"],
  ["supplier_return.settle", "Record supplier return settlement"],
  ["supplier_return.receive_replacement", "Receive supplier replacement goods"],
  ["stocktake.read", "View stocktakes"],
  ["stocktake.create", "Create stocktakes"],
  ["stocktake.update", "Update stocktakes"],
  ["repair.read", "View repairs"],
  ["repair.create", "Create repair tickets"],
  ["repair.update", "Update repairs"],
  ["repair.diagnose", "Diagnose repairs"],
  ["repair.media.read", "View repair evidence media"],
  ["repair.media.create", "Upload repair evidence media"],
  ["repair.media.delete", "Delete repair evidence media"],
  ["warranty.read", "View warranty cases"],
  ["warranty.create", "Create warranty cases"],
  ["handover.read", "View device handovers"],
  ["quality.read", "View quality checks"],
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
  "BOD",
  "SYSTEM_ADMIN",
];

const LEGACY_ROLE_MAPPINGS = {
  ADMIN: "SYSTEM_ADMIN",
  STAFF: "POS_STAFF",
  STORE_MANAGER: "STORE_SUPERVISOR",
  WAREHOUSE_MANAGER: "WAREHOUSE_STAFF",
};

const HOME_SHOP_THE_LOOK_SECTION = {
  pageKey: "home",
  sectionKey: "shop-the-look",
  eyebrow: "\u0110\u1ed3ng H\u00e0nh C\u00f9ng B\u1ea1n",
  title: "Ki\u1ebfn T\u1ea1o Cu\u1ed9c S\u1ed1ng",
  subtitle: "Tr\u1ecdn V\u1eb9n",
  imageUrl:
    "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168491/roborock/db-media/lifestyle-saros-20-series-12d229b08b3c.png",
  imageAlt:
    "Gia \u0111\u00ecnh th\u01b0 gi\u00e3n c\u00f9ng h\u1ec7 sinh th\u00e1i robot h\u00fat b\u1ee5i Roborock Saros 20 Series",
  items: [
    {
      itemKey: "roborock-saros-20-sonic",
      title: "Roborock Saros 20 Sonic",
      subtitle: "Roborock Vietnam",
      href: "/products/robot-hut-bui/roborock-saros-20-sonic",
      badge: "Flagship",
      imageUrl:
        "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168444/roborock/db-media/thumbnail-website-o-tech-6-eed229ae-3cfe-4281-b07a-731f31963a8b-1d271bfa7d1a.png",
      thumbUrl:
        "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168444/roborock/db-media/thumbnail-website-o-tech-6-eed229ae-3cfe-4281-b07a-731f31963a8b-1d271bfa7d1a.png",
      alt: "Roborock Saros 20 Sonic",
      xPosition: "68%",
      yPosition: "90%",
      metadata: {
        vendor: "Roborock Vietnam",
        priceLabel: "35.990.000 \u0111",
      },
    },
    {
      itemKey: "roborock-saros-20",
      title: "Roborock Saros 20",
      subtitle: "Roborock Vietnam",
      href: "/products/robot-hut-bui/roborock-saros-20",
      badge: "Flagship",
      imageUrl:
        "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168447/roborock/db-media/thumbnail-roborock-1-4cdfa3b42fe8.png",
      thumbUrl:
        "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168447/roborock/db-media/thumbnail-roborock-1-4cdfa3b42fe8.png",
      alt: "Roborock Saros 20",
      xPosition: "48%",
      yPosition: "85%",
      metadata: {
        vendor: "Roborock Vietnam",
        priceLabel: "32.990.000 \u0111",
      },
    },
  ],
};

const HOME_ROBOROCK_APP_SECTION = {
  pageKey: "home",
  sectionKey: "roborock-app",
  title: "Roborock App",
  subtitle: "Tap. Tap. Clean.",
  description:
    "Ch\u1ec9 c\u1ea7n ch\u1ea1m v\u00e0o \u0111i\u1ec7n tho\u1ea1i v\u00e0 \u0111\u1ec3 robot h\u00fat b\u1ee5i b\u1eaft \u0111\u1ea7u l\u00e0m vi\u1ec7c theo \u00fd mu\u1ed1n c\u1ee7a b\u1ea1n. T\u1eadn h\u01b0\u1edfng tr\u1ea3i nghi\u1ec7m d\u1ecdn d\u1eb9p kh\u00f4ng \u00e2u lo v\u1edbi Roborock App!",
  ctaLabel: "Tr\u1ea3i nghi\u1ec7m th\u1eed",
  ctaHref: "/support",
  imageUrl:
    "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168453/roborock/db-media/tien-ich-thong-minh-roborock-app-2-887b0d874353.png",
  imageAlt: "Roborock App overview",
  items: [
    {
      itemKey: "app-3d-map",
      title: "L\u1eadp b\u1ea3n \u0111\u1ed3 3D th\u00f4ng minh",
      subtitle: "L\u1eadp b\u1ea3n \u0111\u1ed3 3D\nth\u00f4ng minh",
      imageUrl:
        "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168453/roborock/db-media/tien-ich-thong-minh-roborock-app-2-887b0d874353.png",
      alt: "L\u1eadp b\u1ea3n \u0111\u1ed3 3D th\u00f4ng minh trong Roborock App",
    },
    {
      itemKey: "app-no-go-zone",
      title: "No-Go Zone",
      subtitle: "\u0110\u1ec1 xu\u1ea5t v\u00f9ng nguy\nhi\u1ec3m c\u1ea7n tr\u00e1nh",
      imageUrl:
        "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168455/roborock/db-media/tien-ich-thong-minh-roborock-app-5-827f4595ad1c.png",
      alt: "No-Go Zone trong Roborock App",
    },
    {
      itemKey: "app-map-management",
      title: "Qu\u1ea3n l\u00fd b\u1ea3n \u0111\u1ed3 ngay trong app",
      subtitle: "Qu\u1ea3n l\u00fd b\u1ea3n \u0111\u1ed3\nngay trong app",
      imageUrl:
        "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168457/roborock/db-media/tien-ich-thong-minh-roborock-app-1-58e5e56a2a3c.png",
      alt: "Qu\u1ea3n l\u00fd b\u1ea3n \u0111\u1ed3 trong Roborock App",
    },
    {
      itemKey: "app-remote-control",
      title: "\u0110i\u1ec1u khi\u1ec3n l\u00e0m s\u1ea1ch m\u1ecdi l\u00fac m\u1ecdi n\u01a1i",
      subtitle: "\u0110i\u1ec1u khi\u1ec3n l\u00e0m s\u1ea1ch\nm\u1ecdi l\u00fac m\u1ecdi n\u01a1i",
      imageUrl:
        "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168459/roborock/db-media/tien-ich-thong-minh-roborock-app-4-7b49b38a093c.png",
      alt: "\u0110i\u1ec1u khi\u1ec3n robot t\u1eeb xa v\u1edbi Roborock App",
    },
  ],
};

const INTRODUCE_SECTION_DEFINITIONS = [
  {
    pageKey: "introduce",
    sectionKey: "hero",
    sortOrder: 10,
    eyebrow: "Roborock Vietnam",
    title: "Giới Thiệu",
    description:
      "Đón đầu xu hướng làm sạch thông minh và hiệu quả, với hơn 15 triệu sản phẩm được bán ra trên 170 quốc gia, Roborock hiện đã được Euromonitor chứng nhận là thương hiệu robot hút bụi bán chạy nhất trên toàn cầu.",
    media: [
      {
        role: "image",
        url: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168494/roborock/db-media/rbr-headbanner-anh-bia-gioi-thieu-3d512dff928e.jpg",
        alt: "Banner giới thiệu Roborock Vietnam",
      },
    ],
  },
  {
    pageKey: "introduce",
    sectionKey: "story",
    sortOrder: 20,
    eyebrow: "Khám phá Roborock",
    title: "Công nghệ làm sạch được tạo ra để nâng cao chất lượng sống.",
    items: [
      {
        itemKey: "paragraph-1",
        body: "Thành lập vào tháng 7 năm 2014, Roborock tập trung vào nghiên cứu, phát triển và sản xuất các sản phẩm robot hút bụi, máy hút bụi lau nhà nhằm nâng cao chất lượng cuộc sống.",
      },
      {
        itemKey: "paragraph-2",
        body: "Đón đầu xu hướng làm sạch thông minh và hiệu quả, Roborock liên tục mở rộng sản phẩm và dịch vụ tại nhiều thị trường trên thế giới.",
      },
      {
        itemKey: "paragraph-3",
        body: "Tại Việt Nam, CÔNG TY TNHH THIẾT BỊ THÔNG MINH O-TECH VIỆT NAM là nhà phân phối độc quyền của thương hiệu Roborock.",
      },
    ],
    media: [
      {
        role: "primary",
        url: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168492/roborock/db-media/roborock-vietnam-2024-0851885c17ae.jpg",
        alt: "Roborock Vietnam 2024",
      },
      {
        role: "secondary",
        url: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168496/roborock/db-media/anh-minh-hoa-8-55de1f85b9ca.jpg",
        alt: "Không gian sống hiện đại với Roborock",
      },
    ],
  },
  {
    pageKey: "introduce",
    sectionKey: "vision-mission",
    sortOrder: 30,
    title: "Tầm nhìn & Sứ mệnh",
    items: [
      {
        itemKey: "vision",
        title: "Tầm nhìn",
        subtitle: "Cải thiện chất lượng cuộc sống bằng những sản phẩm khác biệt",
        body: "Chúng tôi trao cho mọi người quyền có cuộc sống tốt hơn bằng cách tạo ra các sản phẩm thể hiện sự đổi mới và xuất sắc về mặt kỹ thuật.",
      },
      {
        itemKey: "mission",
        title: "Sứ mệnh",
        subtitle: "Trở thành công ty sáng tạo nhất thế giới",
        body: "Chúng tôi muốn được biết đến là công ty công nghệ giúp cải thiện cuộc sống hằng ngày thông qua sự đổi mới, kỹ thuật cao và thiết kế vượt trội.",
      },
    ],
  },
  {
    pageKey: "introduce",
    sectionKey: "core-values",
    sortOrder: 40,
    eyebrow: "Roborock",
    title: "Giá trị cốt lõi",
    description: "Những nguyên tắc tạo nên văn hóa đổi mới và trải nghiệm nhất quán của Roborock trên toàn cầu.",
    items: [
      {
        itemKey: "innovation",
        title: "Đổi mới không ngừng",
        body: "Tại Roborock, đổi mới là hành trình không bao giờ dừng lại. Chúng tôi không ngừng nỗ lực để biến ý tưởng sáng tạo thành các sản phẩm thực sự hữu ích cho khách hàng.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168460/roborock/db-media/anh-minh-hoa-4-8a8e1d462762.jpg",
        alt: "Đổi mới không ngừng tại Roborock",
      },
      {
        itemKey: "real-problem-solving",
        title: "Giải quyết vấn đề thực tế",
        body: "Chúng tôi tạo ra sản phẩm để giải quyết những vấn đề thực tế, luôn suy nghĩ cẩn thận để tạo ra sự khác biệt rõ ràng cho cuộc sống của mọi người.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168462/roborock/db-media/anh-minh-hoa-5-ff3ba7c4e212.jpg",
        alt: "Roborock giải quyết vấn đề thực tế",
      },
      {
        itemKey: "customer-first",
        title: "Khách hàng là trung tâm",
        body: "Từ phát triển sản phẩm đến nội dung hỗ trợ, chúng tôi luôn đặt khách hàng lên hàng đầu để mọi người dễ dàng kết nối và hiểu cách Roborock có thể trợ giúp.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168464/roborock/db-media/anh-minh-hoa-6-fba504c50e03.jpg",
        alt: "Khách hàng là trung tâm trong mọi trải nghiệm Roborock",
      },
    ],
  },
  {
    pageKey: "introduce",
    sectionKey: "quote",
    sortOrder: 50,
    items: [
      {
        itemKey: "founder-quote",
        title: "Richard Chang, CEO & Founder Roborock",
        body: "Khi nhận thấy thị trường cần một thế hệ robot hút bụi tốt hơn, chúng tôi đã bắt đầu hành trình tạo ra những sản phẩm làm sạch thông minh, đáng tin cậy và dễ sử dụng hơn cho mọi gia đình.",
      },
    ],
  },
  {
    pageKey: "introduce",
    sectionKey: "timeline",
    sortOrder: 60,
    eyebrow: "Roborock 10 năm phát triển",
    title: "Hành trình xây dựng một thương hiệu làm sạch toàn cầu.",
    items: [
      {
        itemKey: "2014",
        badge: "2014",
        title: "Tháng 7 năm 2014",
        body: "Beijing Roborock Technology Co., Ltd. được thành lập và bắt đầu hành trình nghiên cứu công nghệ làm sạch thông minh.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2016",
        badge: "2016",
        title: "Tháng 9 năm 2016",
        body: "Sản phẩm Mi Home robotic thế hệ đầu tiên được mở bán và nhanh chóng trở thành một trong những sản phẩm robot hút bụi nổi bật tại Trung Quốc.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2017",
        badge: "2017",
        title: "Ngày 19 tháng 9 năm 2017",
        body: "Roborock ra mắt sản phẩm thế hệ thứ hai, tiếp tục khẳng định năng lực công nghệ trong lĩnh vực robot hút bụi.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2018",
        badge: "2018",
        title: "Năm 2018",
        body: "Roborock mở rộng ra nhiều thị trường lớn tại châu Âu như Vương Quốc Anh và Đức.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168469/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-4-5cf0e202511f.jpg",
      },
      {
        itemKey: "2019",
        badge: "2019",
        title: "Năm 2019",
        body: "Roborock có mặt tại Mỹ và tiếp tục được ghi nhận qua các giải thưởng thiết kế quốc tế.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168469/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-4-5cf0e202511f.jpg",
      },
      {
        itemKey: "2020",
        badge: "2020",
        title: "Ngày 21 tháng 2 năm 2020",
        body: "Roborock phát hành cổ phiếu, mã số trái phiếu 688169.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168469/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-4-5cf0e202511f.jpg",
      },
      {
        itemKey: "2024",
        badge: "2024",
        title: "Tháng 7 năm 2024",
        body: "Roborock kỷ niệm 10 năm thành lập.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168472/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-3-9fcf9ff23b64.jpg",
      },
    ],
  },
  {
    pageKey: "introduce",
    sectionKey: "awards",
    sortOrder: 70,
    eyebrow: "Dấu ấn toàn cầu",
    title: "Giải thưởng và chứng nhận",
    description: "Từ thiết kế công nghiệp đến trải nghiệm sử dụng, Roborock liên tục được ghi nhận bởi các tổ chức quốc tế uy tín.",
  },
  {
    pageKey: "introduce",
    sectionKey: "award-logos",
    sortOrder: 80,
    items: [
      { itemKey: "award-1", imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168473/roborock/db-media/giai-thuong-roborock-2-dc0fa8fe9fa6.png", alt: "Giải thưởng Roborock 1" },
      { itemKey: "award-2", imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168476/roborock/db-media/giai-thuong-roborock-3-37e9775fbd0f.png", alt: "Giải thưởng Roborock 2" },
      { itemKey: "award-3", imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168478/roborock/db-media/giai-thuong-roborock-4-87e3bbbc30f6.png", alt: "Giải thưởng Roborock 3" },
      { itemKey: "award-4", imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168480/roborock/db-media/giai-thuong-roborock-5-c25ee0681562.png", alt: "Giải thưởng Roborock 4" },
      { itemKey: "award-5", imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168481/roborock/db-media/giai-thuong-roborock-6-8e5dd4523700.png", alt: "Giải thưởng Roborock 5" },
      { itemKey: "award-6", imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168483/roborock/db-media/giai-thuong-roborock-7-abf932aba5ed.png", alt: "Giải thưởng Roborock 6" },
      { itemKey: "award-7", imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168485/roborock/db-media/giai-thuong-roborock-8-cbdc185b9e0a.png", alt: "Giải thưởng Roborock 7" },
      { itemKey: "award-8", imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168486/roborock/db-media/giai-thuong-roborock-9-d5fbf715a440.png", alt: "Giải thưởng Roborock 8" },
    ],
  },
  {
    pageKey: "introduce",
    sectionKey: "contact",
    sortOrder: 90,
    eyebrow: "Roborock Vietnam",
    title: "Kết Nối Cùng Chúng Tôi",
    description:
      "CÔNG TY TNHH THIẾT BỊ THÔNG MINH O-TECH VIỆT NAM - Nhà Phân Phối Độc Quyền Tại Việt Nam\nChúng tôi luôn sẵn sàng hỗ trợ bạn tìm hiểu sản phẩm, chính sách bảo hành và các giải pháp làm sạch phù hợp cho gia đình.",
    items: [
      { itemKey: "address", title: "Địa chỉ", body: "Tầng 7, Tòa nhà UOA, Số 6 Đ. Tân Trào, Phường Tân Mỹ, TP. Hồ Chí Minh" },
      { itemKey: "hotline", title: "Hotline", body: "1900 633353", href: "tel:1900633353" },
      { itemKey: "email", title: "Email", body: "service@o-tech.com.vn", href: "mailto:service@o-tech.com.vn" },
      { itemKey: "zalo", title: "Zalo OA", body: "OTech VietNam", href: "https://zalo.me/410110319319566929" },
      { itemKey: "facebook", title: "Facebook", body: "O-Tech Vietnam", href: "https://www.facebook.com/otechvietnam" },
    ],
  },
];

const INTRODUCE_SECTION_DEFINITIONS_V2 = INTRODUCE_SECTION_DEFINITIONS;

const ROLE_PERMISSION_KEYS = {
  SYSTEM_ADMIN: PERMISSIONS.map(([key]) => key),
  PRODUCT_MANAGER: PRODUCT_MANAGER_PERMISSIONS,
  CUSTOMER: ["cart.read", "cart.update", "profile.read", "profile.update", "complaint.create_self", "warranty.create_self", "warranty.read_self", "warranty.supplier_consent", "notification.read", "notification.update"],
  POS_STAFF: [
    "customer.read",
    "customer.update",
    "inventory.read",
    "notification.read",
    "pos.sale.create",
    "pos.sale.read",
    "pos.checkout.create",
    "pos_order.update",
    "customer_ticket.create",
    "customer_ticket.read",
    "warranty.create",
    "warranty.read",
    "after_sales.create",
    "after_sales.read",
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
    "stock_shortage.read",
    "stock_shortage.create",
    "purchase_order.read",
    "goods_receipt.read",
    "goods_receipt.create",
    "goods_receipt.count",
    "goods_receipt.qc",
    "goods_receipt.post",
    "after_sales.read",
    "after_sales.receive",
    "warranty.receive",
    "warranty.replacement_issue",
    "warranty.supplier_dispatch",
    "supplier_return.read",
    "supplier_return.create",
    "supplier_return.receive_replacement",
    "supplier_return.ship",
  ],
  TECHNICAL_STAFF: [
    "customer_ticket.read",
    "notification.read",
    "repair.read",
    "repair.update",
    "repair.diagnose",
    "repair.media.read",
    "repair.media.create",
    "repair.media.delete",
    "warranty.read",
    "after_sales.read",
    "after_sales.diagnose",
    "warranty.receive",
    "warranty.inspect",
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
    "after_sales.read",
    "after_sales.create",
    "after_sales.service_review",
    "complaint.read",
    "complaint.review",
    "complaint.resolve",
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
    "stocktake.read",
    "transfer.create",
    "transfer.read",
    "user.read",
    "user.update",
    "workflow.approve",
    "goods_receipt.read",
    "goods_receipt.qc",
    "stock_shortage.read",
    "stock_shortage.create",
    "stock_shortage.store_approve",
    "after_sales.read",
    "after_sales.create",
    "after_sales.service_review",
    "after_sales.approve",
    "warranty.replacement_approve",
    "supplier_return.read",
    "supplier_return.store_approve",
    "after_sales.refund",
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
    "stock_shortage.read",
    "stock_shortage.create",
    "stock_shortage.ops_review",
    "purchase_order.read",
    "supplier_return.read",
    "supplier_return.create",
    "supplier_return.ops_review",
    "supplier_return.settle",
    "warranty.replacement_approve",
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
    "stock_shortage.read",
    "purchase_order.read",
    "purchase_order.send",
    "purchase_order.confirm",
    "after_sales.read",
    "after_sales.approve",
    "after_sales.refund",
    "after_sales.exception_approve",
    "supplier_return.read",
    "supplier_return.bod_approve",
    "warranty.replacement_approve",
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
  for (const name of STANDARD_ROLE_NAMES) {
    const existingRole = await prisma.role.findUnique({
      where: { name },
      select: { id: true },
    });
    if (!existingRole) {
      await prisma.role.create({ data: { name } });
    }
  }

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

  const normalizedRoles = await prisma.role.findMany();
  Object.keys(roleMap).forEach((key) => delete roleMap[key]);
  normalizedRoles.forEach((role) => (roleMap[role.name] = role.id));

  // ── Permissions ───────────────────────────────────────
  for (const permission of PERMISSIONS.map(permissionCatalogItem)) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      update: {
        name: permission.name,
        moduleKey: permission.moduleKey,
        moduleName: permission.moduleName,
        actionKey: permission.actionKey,
        sortOrder: permission.sortOrder,
      },
      create: permission,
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

  for (const [roleName, permissionKeys] of Object.entries(ROLE_PERMISSION_KEYS)) {
    const roleId = roleMap[roleName];
    if (!roleId) continue;

    const desiredPermissionIds = permissionKeys
      .map((permissionKey) => permissionMap[permissionKey])
      .filter(Boolean);

    await prisma.rolePermission.deleteMany({
      where: {
        roleId,
        ...(desiredPermissionIds.length ? { permissionId: { notIn: desiredPermissionIds } } : {}),
      },
    });
  }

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
    { fullName: "BOD Executive", email: "bod@roborock.com", roleId: roleMap.BOD },
    { fullName: "Store Supervisor Quan 1", email: "supervisor.q1@roborock.com", roleId: roleMap.STORE_SUPERVISOR },
    { fullName: "Store Supervisor Quan 7", email: "supervisor.q7@roborock.com", roleId: roleMap.STORE_SUPERVISOR },
    { fullName: "POS Staff Quan 1", email: "pos.q1@roborock.com", roleId: roleMap.POS_STAFF },
    { fullName: "POS Staff Quan 7", email: "pos.q7@roborock.com", roleId: roleMap.POS_STAFF },
    { fullName: "Customer Service Staff", email: "service@roborock.com", roleId: roleMap.CUSTOMER_SERVICE_STAFF },
    { fullName: "Warehouse Staff", email: "warehouse@roborock.com", roleId: roleMap.WAREHOUSE_STAFF },
    { fullName: "Warehouse Staff Quan 1", email: "warehouse.q1@roborock.com", roleId: roleMap.WAREHOUSE_STAFF },
    { fullName: "Warehouse Staff Quan 7", email: "warehouse.q7@roborock.com", roleId: roleMap.WAREHOUSE_STAFF },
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

  // Branches
  await Promise.all([
    upsertBranchByEmail({
      name: "Chi Nhánh Bến Nghé",
      address: "123 Nguyễn Huệ, Phường Bến Nghé, Thành phố Hồ Chí Minh",
      city: "Thành phố Hồ Chí Minh",
      district: "Phường Bến Nghé",
      latitude: 10.773615,
      longitude: 106.703051,
      phone: "0901234567",
      email: "q1@roborock.com",
      managerId: requireId(userMap["supervisor.q1@roborock.com"], "branch q1 manager"),
      status: "ACTIVE",
    }),
    upsertBranchByEmail({
      name: "Chi Nhánh Tân Hưng",
      address: "456 Nguyễn Thị Thập, Phường Tân Hưng, Thành phố Hồ Chí Minh",
      city: "Thành phố Hồ Chí Minh",
      district: "Phường Tân Hưng",
      latitude: 10.738021,
      longitude: 106.713173,
      phone: "0907654321",
      email: "q7@roborock.com",
      managerId: requireId(userMap["supervisor.q7@roborock.com"], "branch q7 manager"),
      status: "ACTIVE",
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
  const branchStaffRows = [
    { branchId: requireId(branchIdQ1, "branch q1"), staffId: requireId(userMap["supervisor.q1@roborock.com"], "supervisor q1") },
    { branchId: requireId(branchIdQ1, "branch q1"), staffId: requireId(userMap["pos.q1@roborock.com"], "pos q1") },
    { branchId: requireId(branchIdQ1, "branch q1"), staffId: requireId(userMap["service@roborock.com"], "service") },
    { branchId: requireId(branchIdQ1, "branch q1"), staffId: requireId(userMap["tech@roborock.com"], "tech") },
    { branchId: requireId(branchIdQ1, "branch q1"), staffId: requireId(userMap["warehouse@roborock.com"], "warehouse") },
    { branchId: requireId(branchIdQ1, "branch q1"), staffId: requireId(userMap["warehouse.q1@roborock.com"], "warehouse q1") },
    { branchId: requireId(branchIdQ7, "branch q7"), staffId: requireId(userMap["supervisor.q7@roborock.com"], "supervisor q7") },
    { branchId: requireId(branchIdQ7, "branch q7"), staffId: requireId(userMap["pos.q7@roborock.com"], "pos q7") },
    { branchId: requireId(branchIdQ7, "branch q7"), staffId: requireId(userMap["warehouse.q7@roborock.com"], "warehouse q7") },
  ];

  await prisma.branchStaff.createMany({
    skipDuplicates: true,
    data: branchStaffRows,
  });

  // ── Warehouses ─────────────────────────────────────────
  const warehouseSeeds = [
    {
      name: "Kho Chi Nhánh Bến Nghé",
      type: "BRANCH",
      branchId: requireId(branchIdQ1, "warehouse q1 branch"),
    },
    {
      name: "Kho Chi Nhánh Tân Hưng",
      type: "BRANCH",
      branchId: requireId(branchIdQ7, "warehouse q7 branch"),
    },
  ];

  for (const warehouse of warehouseSeeds) {
    await prisma.warehouse.upsert({
      where: {
        uq_warehouse_branch_name: {
          branchId: warehouse.branchId,
          name: warehouse.name,
        },
      },
      update: {
        type: warehouse.type,
      },
      create: warehouse,
    });
  }

  const warehouses = await prisma.warehouse.findMany();
  const warehouseMap = {};
  warehouses.forEach((w) => (warehouseMap[w.name] = w.id));

  // ── Categories ─────────────────────────────────────────
  const categorySeeds = [
    { name: "Robot Hút Bụi", slug: "robot-hut-bui", sortOrder: 10, status: "PUBLISHED" },
    { name: "Máy Hút Bụi", slug: "may-hut-bui", sortOrder: 20, status: "PUBLISHED" },
    { name: "Phụ Kiện", slug: "phu-kien", sortOrder: 30, status: "PUBLISHED" },
    { name: "Dung Dịch", slug: "dung-dich", sortOrder: 40, status: "PUBLISHED" },
  ];

  for (const category of categorySeeds) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: category,
      create: category,
    });
  }

  const categories = await prisma.category.findMany();
  const categoryMap = {};
  categories.forEach((c) => (categoryMap[c.slug] = c.id));

  await prisma.category.updateMany({
    where: { slug: "robot-hut-bui" },
    data: {
      imageUrl: resolveSeedMediaUrl("https://res.cloudinary.com/dklotqbdy/image/upload/v1783168432/roborock/db-media/banner-saros-10-f10443c05bce.jpg"),
      heroImageUrl: resolveSeedMediaUrl("https://res.cloudinary.com/dklotqbdy/image/upload/v1783168432/roborock/db-media/banner-saros-10-f10443c05bce.jpg"),
      heroAlt: "Robot hút bụi Roborock trong không gian gia đình",
    },
  });

  await prisma.category.updateMany({
    where: { slug: "may-hut-bui" },
    data: {
      imageUrl: resolveSeedMediaUrl("https://res.cloudinary.com/dklotqbdy/image/upload/v1783168434/roborock/db-media/phu-kien-may-hut-bui-db1c38ba-717a-4627-a2ca-b677f8329edf-0c93cdc8e42d.jpg"),
      heroImageUrl: resolveSeedMediaUrl("https://res.cloudinary.com/dklotqbdy/image/upload/v1783168434/roborock/db-media/phu-kien-may-hut-bui-db1c38ba-717a-4627-a2ca-b677f8329edf-0c93cdc8e42d.jpg"),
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

  const productImageRows = [];
  const productVariantRows = [];

  for (const product of PRODUCTS_JSON) {
    if (!product.slug) {
      continue;
    }

    const categorySlug = getCategorySlug(product.tags);
    const categoryId =
      categoryMap[categorySlug] || categoryMap["robot-hut-bui"];
    const sku = slugSkuMap[product.slug];
    const images = buildSeedProductImages(product);
    const variants = buildSeedProductVariants(product);
    const productData = {
      categoryId,
      name: product.title || "Untitled Product",
      slug: product.slug,
      sku,
      brand: "Roborock",
      shortDescription: buildProductShortDescription(product.description),
      description: product.description || null,
      features: Array.isArray(product.features) ? product.features : null,
      specifications: Array.isArray(product.specifications) ? product.specifications : null,
      thumbnail: resolveSeedMediaUrl(product.thumbnail) || images[0]?.imageUrl || null,
      priceOnline: product.price ?? 0,
      pricePos: product.price ?? 0,
      weight: null,
      warrantyMonths: 24,
      status: product.available === false ? "INACTIVE" : "ACTIVE",
    };

    const existingProduct = await prisma.product.findUnique({
      where: { slug: product.slug },
      select: { id: true, sku: true },
    });
    const savedSku = existingProduct?.sku || sku;
    const safeProductData = { ...productData, sku: savedSku };

    const savedProduct = existingProduct
      ? await prisma.product.update({
          where: { id: existingProduct.id },
          data: safeProductData,
          select: { id: true },
        })
      : await prisma.product.create({
          data: safeProductData,
          select: { id: true },
        });

    productImageRows.push(
      ...images.map((image) => ({
        productId: savedProduct.id,
        imageUrl: image.imageUrl,
        alt: image.alt,
        role: image.role,
        isPrimary: image.isPrimary,
        sortOrder: image.sortOrder,
        deletedAt: null,
      })),
    );

    productVariantRows.push(
      ...variants.map((variant) => ({
        productId: savedProduct.id,
        name: variant.name,
        sku: variant.sku,
        colorName: variant.colorName,
        colorHex: variant.colorHex,
        thumbnail: variant.thumbnail,
        priceOnline: variant.priceOnline,
        pricePos: variant.pricePos,
        sortOrder: variant.sortOrder,
        status: variant.status,
      })),
    );
  }

  if (productImageRows.length) {
    const existingImages = await prisma.productImage.findMany({
      where: {
        productId: { in: [...new Set(productImageRows.map((image) => image.productId))] },
      },
      select: {
        id: true,
        productId: true,
        imageUrl: true,
        alt: true,
        role: true,
        isPrimary: true,
        sortOrder: true,
        deletedAt: true,
      },
    });
    const imageKey = (image) => `${image.productId}::${image.imageUrl}`;
    const existingImageMap = new Map(existingImages.map((image) => [imageKey(image), image]));
    const imagesToCreate = [];

    for (const image of productImageRows) {
      const existingImage = existingImageMap.get(imageKey(image));
      if (!existingImage) {
        imagesToCreate.push(image);
        continue;
      }

      if (
        existingImage.alt !== image.alt ||
        existingImage.role !== image.role ||
        existingImage.isPrimary !== image.isPrimary ||
        existingImage.sortOrder !== image.sortOrder ||
        existingImage.deletedAt !== null
      ) {
        await prisma.productImage.update({
          where: { id: existingImage.id },
          data: image,
        });
      }
    }

    if (imagesToCreate.length) {
      await prisma.productImage.createMany({ data: imagesToCreate });
    }
  }

  if (productVariantRows.length) {
    const existingVariants = await prisma.productVariant.findMany({
      where: {
        sku: { in: productVariantRows.map((variant) => variant.sku).filter(Boolean) },
      },
      select: { id: true, sku: true },
    });
    const existingVariantMap = new Map(existingVariants.map((variant) => [variant.sku, variant.id]));

    for (const variant of productVariantRows) {
      const existingVariantId = existingVariantMap.get(variant.sku);
      if (existingVariantId) {
        await prisma.productVariant.update({
          where: { id: existingVariantId },
          data: variant,
        });
      } else {
        await prisma.productVariant.create({ data: variant });
      }
    }
  }

  const products = await prisma.product.findMany();
  const productMap = {};
  const productBySlugMap = {};
  products.forEach((p) => {
    productMap[p.sku] = p.id;
    productBySlugMap[p.slug] = p.id;
  });

  const homePage = await prisma.page.upsert({
    where: { key: HOME_SHOP_THE_LOOK_SECTION.pageKey },
    update: {
      title: "home",
      status: "PUBLISHED",
    },
    create: {
      key: HOME_SHOP_THE_LOOK_SECTION.pageKey,
      slug: "",
      title: "home",
      status: "PUBLISHED",
    },
    select: { id: true },
  });

  const homeCoreSections = [
    {
      sectionKey: "hero",
      eyebrow: "Roborock Việt Nam",
      title: "Thiết bị làm sạch thông minh cho ngôi nhà hiện đại",
      subtitle: "Khám phá robot hút bụi và máy hút bụi lau sàn chính hãng.",
      ctaLabel: "Xem sản phẩm",
      ctaHref: "/products",
      sortOrder: 10,
      media: [{
        role: "video",
        mediaType: "VIDEO",
        url: "https://res.cloudinary.com/dklotqbdy/video/upload/v1783168439/roborock/db-media/312177d5d70c4b0e93479f2be79f7baa-hd-1080p-7-2mbps-82170092-c31c94d6cda2.mp4",
        posterUrl: PRODUCTS_JSON[0]?.thumbnail,
        alt: "Video giới thiệu công nghệ Roborock",
      }],
    },
    {
      sectionKey: "featured_products",
      title: "Sản phẩm nổi bật",
      subtitle: "Các lựa chọn được quan tâm tại Roborock Việt Nam.",
      ctaLabel: "Xem tất cả",
      ctaHref: "/products",
      sortOrder: 20,
    },
    {
      sectionKey: "brand_video",
      title: "Công nghệ làm sạch Roborock",
      description: "Giới thiệu trải nghiệm làm sạch tự động và đồng bộ trong hệ sinh thái Roborock.",
      sortOrder: 30,
    },
  ];
  for (const sectionDefinition of homeCoreSections) {
    await upsertStructuredPageSection(homePage.id, sectionDefinition);
  }

  const layoutPage = await prisma.page.upsert({
    where: { key: "layout" },
    update: { title: "Bố cục dùng chung", status: "PUBLISHED" },
    create: { key: "layout", title: "Bố cục dùng chung", status: "PUBLISHED" },
    select: { id: true },
  });
  for (const sectionDefinition of [
    {
      sectionKey: "customer-navbar",
      title: "Roborock Việt Nam",
      description: "Điều hướng mua sắm và hỗ trợ khách hàng.",
      sortOrder: 10,
      media: [{
        role: "logo",
        mediaType: "IMAGE",
        url: "https://roborock.com.vn/cdn/shop/files/logo.png?v=1724140218",
        alt: "Roborock Việt Nam",
      }],
    },
    {
      sectionKey: "customer-footer",
      title: "Roborock Việt Nam",
      description: "Sản phẩm chính hãng, bảo hành và hỗ trợ sau bán hàng.",
      sortOrder: 20,
      media: [{
        role: "logo",
        mediaType: "IMAGE",
        url: "https://roborock.com.vn/cdn/shop/files/logo.png?v=1724140218",
        alt: "Roborock Việt Nam",
      }],
    },
  ]) {
    await upsertStructuredPageSection(layoutPage.id, sectionDefinition);
  }

  const productsPage = await prisma.page.upsert({
    where: { key: "products" },
    update: { title: "Sản phẩm", status: "PUBLISHED" },
    create: { key: "products", slug: "products", title: "Sản phẩm", status: "PUBLISHED" },
    select: { id: true },
  });
  await upsertStructuredPageSection(productsPage.id, {
    sectionKey: "banner",
    title: "Sản phẩm Roborock",
    subtitle: "So sánh và chọn thiết bị phù hợp với nhu cầu làm sạch.",
    sortOrder: 10,
  });

  const demoBannerData = {
    pageKey: "home",
    title: "Roborock Saros 20",
    subtitle: "Làm sạch mạnh mẽ, vận hành tự động và gọn gàng hơn mỗi ngày.",
    ctaText: "Xem sản phẩm",
    ctaLink: `/products/${PRODUCTS_JSON[0]?.slug || ""}`,
    desktopImageUrl: PRODUCTS_JSON[0]?.thumbnail || null,
    mobileImageUrl: PRODUCTS_JSON[0]?.thumbnail || null,
    alt: "Roborock Saros 20",
    sortOrder: 10,
    status: "ACTIVE",
    deletedAt: null,
  };
  const existingDemoBanner = await prisma.clientBanner.findFirst({
    where: { pageKey: demoBannerData.pageKey, title: demoBannerData.title },
    select: { id: true },
  });
  if (existingDemoBanner) {
    await prisma.clientBanner.update({ where: { id: existingDemoBanner.id }, data: demoBannerData });
  } else {
    await prisma.clientBanner.create({ data: demoBannerData });
  }

  const demoVideoData = {
    pageKey: "home",
    sectionKey: "home.brand_video",
    title: "Trải nghiệm công nghệ Roborock",
    description: "Video thương hiệu dùng cho dữ liệu demo và kiểm tra màn quản lý nội dung.",
    videoUrl: "https://res.cloudinary.com/dklotqbdy/video/upload/v1783168439/roborock/db-media/312177d5d70c4b0e93479f2be79f7baa-hd-1080p-7-2mbps-82170092-c31c94d6cda2.mp4",
    posterUrl: PRODUCTS_JSON[0]?.thumbnail || null,
    autoplay: false,
    muted: true,
    loop: false,
    sortOrder: 10,
    status: "ACTIVE",
    deletedAt: null,
  };
  const existingDemoVideo = await prisma.clientVideo.findFirst({
    where: { sectionKey: demoVideoData.sectionKey, title: demoVideoData.title },
    select: { id: true },
  });
  if (existingDemoVideo) {
    await prisma.clientVideo.update({ where: { id: existingDemoVideo.id }, data: demoVideoData });
  } else {
    await prisma.clientVideo.create({ data: demoVideoData });
  }

  const heroVideoData = {
    pageKey: "home",
    sectionKey: "home.hero",
    title: "Video hero Roborock",
    description: "Video giới thiệu công nghệ làm sạch Roborock trên trang chủ.",
    videoUrl: demoVideoData.videoUrl,
    posterUrl: null,
    autoplay: true,
    muted: true,
    loop: true,
    sortOrder: 1,
    status: "ACTIVE",
    deletedAt: null,
  };
  const existingHeroVideo = await prisma.clientVideo.findFirst({
    where: { sectionKey: heroVideoData.sectionKey, title: heroVideoData.title },
    select: { id: true },
  });
  if (existingHeroVideo) {
    await prisma.clientVideo.update({ where: { id: existingHeroVideo.id }, data: heroVideoData });
  } else {
    await prisma.clientVideo.create({ data: heroVideoData });
  }

  const homeShopTheLookSection = resolveSeedMediaDeep(HOME_SHOP_THE_LOOK_SECTION);
  const homeRoborockAppSection = resolveSeedMediaDeep(HOME_ROBOROCK_APP_SECTION);

  const shopTheLookSection = await prisma.pageSection.upsert({
    where: {
      uq_page_section_key: {
        pageId: homePage.id,
        sectionKey: homeShopTheLookSection.sectionKey,
      },
    },
    update: {
      eyebrow: homeShopTheLookSection.eyebrow,
      title: homeShopTheLookSection.title,
      subtitle: homeShopTheLookSection.subtitle,
      isActive: true,
    },
    create: {
      pageId: homePage.id,
      sectionKey: homeShopTheLookSection.sectionKey,
      eyebrow: homeShopTheLookSection.eyebrow,
      title: homeShopTheLookSection.title,
      subtitle: homeShopTheLookSection.subtitle,
      sortOrder: 40,
      isActive: true,
    },
    select: { id: true },
  });

  await upsertSectionMedia(
    shopTheLookSection.id,
    {
      role: "image",
      mediaType: "IMAGE",
      url: homeShopTheLookSection.imageUrl,
      alt: homeShopTheLookSection.imageAlt,
      sortOrder: 0,
    },
    0,
  );

  for (const [index, item] of homeShopTheLookSection.items.entries()) {
    await upsertSectionItem(shopTheLookSection.id, item, index);
  }

  const roborockAppSection = await prisma.pageSection.upsert({
    where: {
      uq_page_section_key: {
        pageId: homePage.id,
        sectionKey: homeRoborockAppSection.sectionKey,
      },
    },
    update: {
      title: homeRoborockAppSection.title,
      subtitle: homeRoborockAppSection.subtitle,
      description: homeRoborockAppSection.description,
      ctaLabel: homeRoborockAppSection.ctaLabel,
      ctaHref: homeRoborockAppSection.ctaHref,
      isActive: true,
    },
    create: {
      pageId: homePage.id,
      sectionKey: homeRoborockAppSection.sectionKey,
      title: homeRoborockAppSection.title,
      subtitle: homeRoborockAppSection.subtitle,
      description: homeRoborockAppSection.description,
      ctaLabel: homeRoborockAppSection.ctaLabel,
      ctaHref: homeRoborockAppSection.ctaHref,
      sortOrder: 45,
      isActive: true,
    },
    select: { id: true },
  });

  await upsertSectionMedia(
    roborockAppSection.id,
    {
      role: "image",
      mediaType: "IMAGE",
      url: homeRoborockAppSection.imageUrl,
      alt: homeRoborockAppSection.imageAlt,
      sortOrder: 0,
    },
    0,
  );

  for (const [index, item] of homeRoborockAppSection.items.entries()) {
    await upsertSectionItem(roborockAppSection.id, item, index);
  }

  const introducePage = await prisma.page.upsert({
    where: { key: "introduce" },
    update: {
      title: "Giới thiệu",
      description: "Thông tin thương hiệu Roborock Việt Nam",
      status: "PUBLISHED",
    },
    create: {
      key: "introduce",
      slug: "gioi-thieu",
      title: "Giới thiệu",
      description: "Thông tin thương hiệu Roborock Việt Nam",
      status: "PUBLISHED",
    },
    select: { id: true },
  });

  for (const sectionDefinition of INTRODUCE_SECTION_DEFINITIONS_V2) {
    await upsertStructuredPageSection(introducePage.id, sectionDefinition);
  }

  const demoOnlineOrders = [
    {
      customerEmail: "customer1@gmail.com",
      branchName: "Chi Nhánh Bến Nghé",
      status: "PENDING_CONFIRMATION",
      paymentMethod: "COD",
      paymentStatus: "PENDING",
      shippingFee: 30000,
      shippingAddress:
        "Nguyen Van A | 0901111222 | Chung cư Landmark | 123 Nguyễn Huệ, Phường Bến Nghé, Thành phố Hồ Chí Minh",
      note: "[seed-online-order] Đơn chờ xác nhận cho customer1",
      createdAt: orderDateOffset(4),
      items: [
        { slug: "roborock-f25-rt-gen-2", quantity: 1, price: 7490000 },
        { slug: "roborock-h60-hub-ultra", quantity: 1, price: 11990000 },
      ],
    },
    {
      customerEmail: "customer1@gmail.com",
      branchName: "Chi Nhánh Tân Hưng",
      status: "SHIPPING",
      paymentMethod: "VNPAY",
      paymentStatus: "SUCCEEDED",
      shippingFee: 35000,
      shippingProvider: "GHN",
      shippingOrderCode: "GHN-DEMO-1002",
      trackingNumber: "GHN1002",
      trackingUrl: "https://roborock.com.vn/orders/1002",
      shippingAddress:
        "Nguyen Van A | 0901111222 | Nhà riêng | 88 Nguyễn Thị Thập, Phường Tân Hưng, Thành phố Hồ Chí Minh",
      note: "[seed-online-order] Đơn đang giao cho customer1",
      createdAt: orderDateOffset(2),
      shippedAt: orderDateOffset(1),
      items: [{ slug: "roborock-qrevo-edge-2", quantity: 1, price: 24990000 }],
    },
    {
      customerEmail: "customer2@gmail.com",
      branchName: "Chi Nhánh Bến Nghé",
      status: "DELIVERED",
      paymentMethod: "BANK_TRANSFER",
      paymentStatus: "SUCCEEDED",
      shippingFee: 25000,
      shippingProvider: "GHTK",
      shippingOrderCode: "GHTK-DEMO-2001",
      trackingNumber: "GHTK2001",
      trackingUrl: "https://roborock.com.vn/orders/2001",
      shippingAddress:
        "Tran Thi B | 0903333444 | Văn phòng | 12 Lê Lợi, Phường Bến Nghé, Thành phố Hồ Chí Minh",
      note: "[seed-online-order] Đơn hoàn tất cho customer2",
      createdAt: orderDateOffset(8),
      deliveredAt: orderDateOffset(5),
      items: [{ slug: "roborock-f25-gen-2", quantity: 1, price: 9490000 }],
    },
    {
      customerEmail: "customer1@gmail.com",
      branchName: "Chi Nhánh Bến Nghé",
      status: "DELIVERED",
      paymentMethod: "BANK_TRANSFER",
      paymentStatus: "SUCCEEDED",
      paymentTransactionCode: "SEED-WARRANTY-EXPIRED-C1-001",
      shippingFee: 30000,
      shippingProvider: "GHN",
      shippingOrderCode: "GHN-SEED-WARRANTY-EXPIRED-C1-001",
      trackingNumber: "GHN-WARRANTY-C1-001",
      trackingUrl: "https://roborock.com.vn/orders/warranty-expired-c1-001",
      shippingAddress:
        "Nguyen Van A | 0901111222 | Chung cư Landmark | 123 Nguyễn Huệ, Phường Bến Nghé, Thành phố Hồ Chí Minh",
      note: "[seed-warranty-expired] Đơn hết hạn bảo hành 1 cho customer1",
      createdAt: new Date("2020-01-10T08:00:00.000Z"),
      confirmedAt: new Date("2020-01-11T08:00:00.000Z"),
      packedAt: new Date("2020-01-12T08:00:00.000Z"),
      shippedAt: new Date("2020-01-13T08:00:00.000Z"),
      deliveredAt: new Date("2020-01-15T08:00:00.000Z"),
      paidAt: new Date("2020-01-11T08:00:00.000Z"),
      items: [{ slug: "roborock-f25-rt-gen-2", quantity: 1, price: 7490000 }],
    },
    {
      customerEmail: "customer1@gmail.com",
      branchName: "Chi Nhánh Tân Hưng",
      status: "DELIVERED",
      paymentMethod: "VNPAY",
      paymentStatus: "SUCCEEDED",
      paymentTransactionCode: "SEED-WARRANTY-EXPIRED-C1-002",
      shippingFee: 35000,
      shippingProvider: "GHTK",
      shippingOrderCode: "GHTK-SEED-WARRANTY-EXPIRED-C1-002",
      trackingNumber: "GHTK-WARRANTY-C1-002",
      trackingUrl: "https://roborock.com.vn/orders/warranty-expired-c1-002",
      shippingAddress:
        "Nguyen Van A | 0901111222 | Nhà riêng | 88 Nguyễn Thị Thập, Phường Tân Hưng, Thành phố Hồ Chí Minh",
      note: "[seed-warranty-expired] Đơn hết hạn bảo hành 2 cho customer1",
      createdAt: new Date("2020-07-20T08:00:00.000Z"),
      confirmedAt: new Date("2020-07-21T08:00:00.000Z"),
      packedAt: new Date("2020-07-22T08:00:00.000Z"),
      shippedAt: new Date("2020-07-23T08:00:00.000Z"),
      deliveredAt: new Date("2020-07-25T08:00:00.000Z"),
      paidAt: new Date("2020-07-21T08:00:00.000Z"),
      items: [{ slug: "roborock-qrevo-edge-2", quantity: 1, price: 24990000 }],
    },
    {
      customerEmail: "customer2@gmail.com",
      branchName: "Chi Nhánh Bến Nghé",
      status: "DELIVERED",
      paymentMethod: "BANK_TRANSFER",
      paymentStatus: "SUCCEEDED",
      paymentTransactionCode: "SEED-WARRANTY-ACTIVE-C2-001",
      shippingFee: 25000,
      shippingProvider: "JNT",
      shippingOrderCode: "JNT-SEED-WARRANTY-ACTIVE-C2-001",
      trackingNumber: "JNT-WARRANTY-C2-001",
      trackingUrl: "https://roborock.com.vn/orders/warranty-active-c2-001",
      shippingAddress:
        "Tran Thi B | 0903333444 | Văn phòng | 12 Lê Lợi, Phường Bến Nghé, Thành phố Hồ Chí Minh",
      note: "[seed-warranty-active] Đơn còn hạn bảo hành cho customer2",
      createdAt: orderDateOffset(35),
      confirmedAt: orderDateOffset(33),
      packedAt: orderDateOffset(32),
      shippedAt: orderDateOffset(31),
      deliveredAt: orderDateOffset(30),
      paidAt: orderDateOffset(33),
      items: [{ slug: "roborock-f25-gen-2", quantity: 1, price: 9490000 }],
    },
  ];

  for (const [demoOrderIndex, demoOrder] of demoOnlineOrders.entries()) {
    const customerId = userMap[demoOrder.customerEmail];
    const branchId = branchMap[demoOrder.branchName] || (demoOrderIndex === 1 ? branchIdQ7 : branchIdQ1);
    const changedBy = userMap["service@roborock.com"] || userMap["admin@roborock.com"];
    const items = demoOrder.items
      .map((item) => ({
        productId: productBySlugMap[item.slug],
        quantity: item.quantity,
        price: item.price,
      }))
      .filter((item) => item.productId);

    if (!customerId || !branchId || !changedBy || !items.length) {
      continue;
    }

    const totalAmount =
      items.reduce((sum, item) => sum + item.price * item.quantity, 0) +
      Number(demoOrder.shippingFee || 0);
    const orderCode = `RBV-SEED-${String(demoOrderIndex + 1).padStart(6, "0")}`;
    const orderData = {
      code: orderCode,
      customerId,
      branchId,
      shippingAddress: demoOrder.shippingAddress,
      paymentMethod: demoOrder.paymentMethod,
      status: demoOrder.status,
      totalAmount,
      shippingFee: demoOrder.shippingFee,
      shippingProvider: demoOrder.shippingProvider || null,
      shippingOrderCode: demoOrder.shippingOrderCode || null,
      trackingUrl: demoOrder.trackingUrl || null,
      trackingNumber: demoOrder.trackingNumber || null,
      note: demoOrder.note,
      ...(demoOrder.confirmedAt ? { confirmedAt: demoOrder.confirmedAt } : {}),
      ...(demoOrder.packedAt ? { packedAt: demoOrder.packedAt } : {}),
      shippedAt: demoOrder.shippedAt || null,
      deliveredAt: demoOrder.deliveredAt || null,
      createdAt: demoOrder.createdAt,
    };

    let existingOrder = await prisma.order.findUnique({
      where: { code: orderCode },
      select: { id: true },
    });

    if (!existingOrder && demoOrder.shippingProvider && demoOrder.shippingOrderCode) {
      existingOrder = await prisma.order.findFirst({
        where: {
          shippingProvider: demoOrder.shippingProvider,
          shippingOrderCode: demoOrder.shippingOrderCode,
        },
        select: { id: true },
      });
    }

    if (!existingOrder) {
      existingOrder = await prisma.order.findFirst({
        where: { note: demoOrder.note },
        select: { id: true },
        orderBy: { id: "desc" },
      });
    }

    const order = existingOrder
      ? await prisma.order.update({
          where: { id: existingOrder.id },
          data: orderData,
          select: { id: true },
        })
      : await prisma.order.create({
          data: orderData,
          select: { id: true },
        });

    for (const item of items) {
      const existingItem = await prisma.orderItem.findFirst({
        where: { orderId: order.id, productId: item.productId },
        select: { id: true },
      });

      if (existingItem) {
        await prisma.orderItem.update({
          where: { id: existingItem.id },
          data: {
            quantity: item.quantity,
            price: item.price,
          },
        });
      } else {
        await prisma.orderItem.create({
          data: {
            orderId: order.id,
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
          },
        });
      }
    }

    const payment = await prisma.payment.findFirst({
      where: { orderId: order.id, method: demoOrder.paymentMethod },
      select: { id: true },
    });
    const paymentData = {
      orderId: order.id,
      method: demoOrder.paymentMethod,
      amount: totalAmount,
      status: demoOrder.paymentStatus,
      ...(demoOrder.paymentTransactionCode
        ? { transactionCode: demoOrder.paymentTransactionCode }
        : {}),
      paidAt: demoOrder.paymentStatus === "SUCCEEDED"
        ? demoOrder.paidAt || demoOrder.createdAt
        : null,
    };
    if (payment) {
      await prisma.payment.update({ where: { id: payment.id }, data: paymentData });
    } else {
      await prisma.payment.create({ data: paymentData });
    }

    const initialHistory = await prisma.orderStatusHistory.findFirst({
      where: {
        orderId: order.id,
        oldStatus: null,
        newStatus: demoOrder.status,
      },
      select: { id: true },
    });
    if (initialHistory) {
      await prisma.orderStatusHistory.update({
        where: { id: initialHistory.id },
        data: { changedBy, changedAt: demoOrder.createdAt },
      });
    } else {
      await prisma.orderStatusHistory.create({
        data: {
          orderId: order.id,
          oldStatus: null,
          newStatus: demoOrder.status,
          changedBy,
          changedAt: demoOrder.createdAt,
        },
      });
    }

    if (demoOrder.status === "SHIPPING" || demoOrder.status === "DELIVERED") {
      const progressHistory = await prisma.orderStatusHistory.findFirst({
        where: {
          orderId: order.id,
          oldStatus: "PENDING_CONFIRMATION",
          newStatus: demoOrder.status,
        },
        select: { id: true },
      });
      const progressHistoryData = {
          orderId: order.id,
          oldStatus: "PENDING_CONFIRMATION",
          newStatus: demoOrder.status,
          changedBy,
          changedAt: demoOrder.status === "DELIVERED"
            ? demoOrder.deliveredAt || demoOrder.createdAt
            : demoOrder.shippedAt || demoOrder.createdAt,
      };
      if (progressHistory) {
        await prisma.orderStatusHistory.update({
          where: { id: progressHistory.id },
          data: progressHistoryData,
        });
      } else {
        await prisma.orderStatusHistory.create({ data: progressHistoryData });
      }
    }
  }

  // ── Suppliers ──────────────────────────────────────────
  // A completed counter-sale order gives POS staff a deterministic record for
  // invoice lookup and for opening an after-sales request from order context.
  const demoPosOrderSeed = {
    branchId: branchIdQ1,
    staffId: userMap["pos.q1@roborock.com"],
    customerId: userMap["customer1@gmail.com"],
    productId: productBySlugMap["roborock-f25-gen-2"],
    quantity: 1,
    price: 9490000,
    paymentMethod: "CASH",
    status: "COMPLETED",
    note: "[seed-pos-order] Đơn tại quầy hoàn tất cho customer1",
    createdAt: orderDateOffset(3),
  };

  if (
    demoPosOrderSeed.branchId &&
    demoPosOrderSeed.staffId &&
    demoPosOrderSeed.customerId &&
    demoPosOrderSeed.productId
  ) {
    const totalAmount = demoPosOrderSeed.price * demoPosOrderSeed.quantity;
    const existingPosOrder = await prisma.posOrder.findFirst({
      where: { note: demoPosOrderSeed.note },
      select: { id: true },
      orderBy: { id: "desc" },
    });
    const posOrderData = {
      branchId: demoPosOrderSeed.branchId,
      staffId: demoPosOrderSeed.staffId,
      customerId: demoPosOrderSeed.customerId,
      totalAmount,
      paymentMethod: demoPosOrderSeed.paymentMethod,
      status: demoPosOrderSeed.status,
      note: demoPosOrderSeed.note,
      createdAt: demoPosOrderSeed.createdAt,
    };
    const posOrder = existingPosOrder
      ? await prisma.posOrder.update({
          where: { id: existingPosOrder.id },
          data: posOrderData,
          select: { id: true },
        })
      : await prisma.posOrder.create({
          data: posOrderData,
          select: { id: true },
        });

    const existingPosOrderItem = await prisma.posOrderItem.findFirst({
      where: {
        posOrderId: posOrder.id,
        productId: demoPosOrderSeed.productId,
      },
      select: { id: true },
    });
    const posOrderItemData = {
      posOrderId: posOrder.id,
      productId: demoPosOrderSeed.productId,
      quantity: demoPosOrderSeed.quantity,
      price: demoPosOrderSeed.price,
    };
    if (existingPosOrderItem) {
      await prisma.posOrderItem.update({
        where: { id: existingPosOrderItem.id },
        data: posOrderItemData,
      });
    } else {
      await prisma.posOrderItem.create({ data: posOrderItemData });
    }

    const existingPosPayment = await prisma.payment.findFirst({
      where: {
        posOrderId: posOrder.id,
        method: demoPosOrderSeed.paymentMethod,
      },
      select: { id: true },
    });
    const posPaymentData = {
      orderId: null,
      posOrderId: posOrder.id,
      method: demoPosOrderSeed.paymentMethod,
      amount: totalAmount,
      status: "SUCCEEDED",
      transactionCode: `SEED-POS-${posOrder.id}`,
      paidAt: demoPosOrderSeed.createdAt,
    };
    if (existingPosPayment) {
      await prisma.payment.update({
        where: { id: existingPosPayment.id },
        data: posPaymentData,
      });
    } else {
      await prisma.payment.create({ data: posPaymentData });
    }

    const seededPosItem = await prisma.posOrderItem.findFirst({
      where: { posOrderId: posOrder.id, productId: demoPosOrderSeed.productId },
      select: { id: true },
    });
    const warrantyCaseSeeds = [
      ["WAITING", "WAITING_FOR_PRODUCT", null, null],
      ["RECEIVED", "PRODUCT_RECEIVED", null, null],
      ["INSPECTING", "TECH_INSPECTING", null, null],
      ["NO-FAULT", "READY_TO_RETURN", "NO_FAULT_FOUND", "Không phát hiện lỗi sau kiểm tra"],
      ["ELIGIBLE", "WAITING_REPLACEMENT_APPROVAL", "WARRANTY_ELIGIBLE", "Pin suy giảm bất thường, đủ điều kiện bảo hành"],
      ["RECHECK", "TECH_RECHECK_REQUIRED", "WARRANTY_ELIGIBLE", "Supervisor yêu cầu kiểm tra lại"],
      ["REPLACEMENT", "REPLACEMENT_APPROVED", "WARRANTY_ELIGIBLE", "Đã duyệt đổi sản phẩm"],
      ["REJECTED", "READY_TO_RETURN", "WARRANTY_REJECTED", "Hư hỏng do sử dụng sai hướng dẫn"],
      ["SUPPLIER-CONFIRM", "WAITING_CUSTOMER_SUPPLIER_CONFIRMATION", "OUT_OF_WARRANTY_SUPPLIER_RETURN", "Chờ khách đồng ý gửi nhà cung cấp"],
      ["SUPPLIER-DISPATCH", "WAITING_SUPPLIER_DISPATCH", "OUT_OF_WARRANTY_SUPPLIER_RETURN", "Khách đã đồng ý, chờ Warehouse gửi NCC"],
      ["SENT-SUPPLIER", "SENT_TO_SUPPLIER", "OUT_OF_WARRANTY_SUPPLIER_RETURN", "Sản phẩm đã gửi nhà cung cấp"],
      ["RETURN", "READY_TO_RETURN", "NO_FAULT_FOUND", "Sản phẩm sẵn sàng trả khách"],
      ["DELIVER-REPLACEMENT", "READY_TO_DELIVER_REPLACEMENT", "WARRANTY_ELIGIBLE", "Máy thay thế sẵn sàng bàn giao"],
      ["COMPLETED", "COMPLETED", "NO_FAULT_FOUND", "Khách đã nhận lại sản phẩm"],
      ["SERIAL-MISMATCH", "SERIAL_MISMATCH", null, "Dữ liệu cũ cần xác minh thông tin sản phẩm"],
    ];
    for (const [suffix, status, inspectionResult, inspectionNote] of warrantyCaseSeeds) {
      const code = `SEED-C1-WARRANTY-${suffix}`;
      const received = !["WAITING_FOR_PRODUCT", "SERIAL_MISMATCH"].includes(status);
      const inspecting = ["TECH_INSPECTING", "TECH_RECHECK_REQUIRED"].includes(status) || Boolean(inspectionResult);
      const completed = status === "COMPLETED";
      const caseData = {
        customerId: demoPosOrderSeed.customerId,
        branchId: demoPosOrderSeed.branchId,
        posOrderId: posOrder.id,
        posOrderItemId: seededPosItem.id,
        productId: demoPosOrderSeed.productId,
        type: "WARRANTY",
        componentType: "MAIN_DEVICE",
        status,
        requestedQuantity: 1,
        acceptedQuantity: received ? 1 : 0,
        serialVerification: received ? "MATCHED" : "PENDING",
        warrantyStartDate: suffix.startsWith("SUPPLIER") ? orderDateOffset(800) : demoPosOrderSeed.createdAt,
        warrantyEndDate: suffix.startsWith("SUPPLIER") ? orderDateOffset(435) : new Date(demoPosOrderSeed.createdAt.getTime() + 24 * 30 * 24 * 60 * 60 * 1000),
        warrantyStatus: suffix.startsWith("SUPPLIER") ? "EXPIRED" : "ACTIVE",
        issueCategory: "Lỗi vận hành",
        deliveryMethod: "SELF_DROPOFF",
        receivedCondition: received ? "Ngoại quan nguyên vẹn, có dấu hiệu hoạt động không ổn định" : null,
        inspectionChecklist: inspecting ? ["Ngoại quan", "Nguồn điện", "Pin", "Khả năng sạc", "Khả năng quay về dock"] : undefined,
        selectedFaultCodes: inspectionResult && inspectionResult !== "NO_FAULT_FOUND" ? ["Pin tụt nhanh", "Không quay về dock"] : undefined,
        inspectionResult,
        inspectionNote,
        inspectedAt: inspecting ? orderDateOffset(1) : null,
        reason: `[seed-warranty] ${code} - máy tụt pin nhanh và không quay về dock`,
        policySnapshot: { version: "SEED-CUSTOMER1", demo: true },
        assignedTechId: userMap["tech@roborock.com"],
        approvedBy: received ? userMap["supervisor.q1@roborock.com"] : null,
        receivedBy: received ? userMap["tech@roborock.com"] : null,
        completedBy: completed ? demoPosOrderSeed.customerId : null,
        requestedAt: orderDateOffset(2),
        receivedAt: received ? orderDateOffset(1) : null,
        completedAt: completed ? new Date() : null,
      };
      const warrantyCase = await prisma.afterSalesCase.upsert({
        where: { code },
        update: caseData,
        create: { code, ...caseData },
      });
      const existingHistory = await prisma.afterSalesHistory.findFirst({ where: { caseId: warrantyCase.id, toStatus: status, note: "Seed customer1 warranty scenario" }, select: { id: true } });
      if (!existingHistory) await prisma.afterSalesHistory.create({ data: { caseId: warrantyCase.id, toStatus: status, changedBy: userMap["tech@roborock.com"], note: "Seed customer1 warranty scenario", metadata: { demo: true, suffix } } });
    }

    const customerTicketSeeds = [
      { key: "general", type: "GENERAL", status: "OPEN", subject: "Hướng dẫn vệ sinh cảm biến", message: "Tôi cần hướng dẫn vệ sinh cảm biến chống rơi của máy.", daysAgo: 8 },
      { key: "order", type: "ORDER_SUPPORT", status: "SERVICE_REVIEWING", subject: "Kiểm tra phụ kiện trong đơn hàng", message: "Nhờ kiểm tra giúp bộ phụ kiện đi kèm sản phẩm.", daysAgo: 18 },
      { key: "technical", type: "PRODUCT_FAULT", status: "TECH_REVIEWING", subject: "Máy phát tiếng ồn khi vận hành", message: "Máy có tiếng ồn bất thường khi chuyển sang chế độ làm sạch sâu.", daysAgo: 34 },
    ];
    for (const seed of customerTicketSeeds) {
      const source = `seed:customer1:${seed.key}`;
      const data = {
        customerId: demoPosOrderSeed.customerId, branchId: demoPosOrderSeed.branchId, posOrderId: posOrder.id,
        productId: demoPosOrderSeed.productId, assignedServiceId: userMap["service@roborock.com"],
        assignedTechId: seed.status === "TECH_REVIEWING" ? userMap["tech@roborock.com"] : null,
        type: seed.type, status: seed.status, subject: seed.subject, message: seed.message, source,
        metadata: { demo: true, demoKey: source }, createdAt: orderDateOffset(seed.daysAgo),
      };
      const existingTicket = await prisma.customerTicket.findFirst({ where: { customerId: demoPosOrderSeed.customerId, source }, select: { id: true } });
      const ticket = existingTicket
        ? await prisma.customerTicket.update({ where: { id: existingTicket.id }, data, select: { id: true } })
        : await prisma.customerTicket.create({ data, select: { id: true } });
      const existingTicketHistory = await prisma.customerTicketHistory.findFirst({ where: { ticketId: ticket.id, toStatus: seed.status }, select: { id: true } });
      if (!existingTicketHistory) await prisma.customerTicketHistory.create({ data: { ticketId: ticket.id, toStatus: seed.status, changedBy: demoPosOrderSeed.customerId, note: seed.message, metadata: { demo: true } } });
    }

    const customerNotificationSeeds = [
      ["order-delivered", "Đơn hàng đã giao", "Đơn hàng của bạn đã được giao thành công.", "ORDER", `/orders/${posOrder.id}`],
      ["support-received", "Đã tiếp nhận yêu cầu hỗ trợ", "Yêu cầu hướng dẫn vệ sinh cảm biến đã được tiếp nhận.", "CUSTOMER_TICKET", "/support?tab=support"],
      ["support-processing", "Yêu cầu đang được xử lý", "Nhân viên chăm sóc khách hàng đang kiểm tra yêu cầu của bạn.", "CUSTOMER_TICKET", "/support?tab=support"],
      ["warranty-received", "Đã nhận sản phẩm bảo hành", "Trung tâm kỹ thuật đã nhận sản phẩm của bạn.", "AFTER_SALES_CASE", "/support?tab=warranty"],
      ["warranty-inspecting", "Sản phẩm đang được kiểm tra", "Kỹ thuật viên đang kiểm tra tình trạng sản phẩm.", "AFTER_SALES_CASE", "/support?tab=warranty"],
      ["warranty-completed", "Hoàn tất yêu cầu bảo hành", "Một yêu cầu bảo hành của bạn đã hoàn tất.", "AFTER_SALES_CASE", "/support?tab=warranty"],
    ];
    for (const [key, title, message, entityType, actionUrl] of customerNotificationSeeds) {
      const existingNotification = await prisma.notification.findFirst({ where: { userId: demoPosOrderSeed.customerId, title, metadata: { path: ["demoKey"], equals: key } }, select: { id: true } });
      const notificationData = { userId: demoPosOrderSeed.customerId, title, message, entityType, actionUrl, isRead: key === "order-delivered", metadata: { demo: true, demoKey: key } };
      if (existingNotification) await prisma.notification.update({ where: { id: existingNotification.id }, data: notificationData });
      else await prisma.notification.create({ data: notificationData });
    }
  }

  const supplierSeeds = [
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
  ];

  for (const supplier of supplierSeeds) {
    await upsertSupplierByIdentity(supplier);
  }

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

  const warehouseIdBenNghe = requireId(warehouseMap["Kho Chi Nhánh Bến Nghé"], "warehouse Ben Nghe");
  const warehouseIdTanHung = requireId(warehouseMap["Kho Chi Nhánh Tân Hưng"], "warehouse Tan Hung");
  const warehouseUserId = requireId(userMap["warehouse@roborock.com"], "warehouse user");
  const supplierRoborockId = requireId(supplierMap["Roborock Vietnam"], "Roborock Vietnam supplier");

  for (const item of importItems) {
    await ensureInventoryMinimum({
      warehouseId: warehouseIdBenNghe,
      productId: requireId(item.productId, "Ben Nghe inventory product"),
      targetQuantity: item.quantity,
    });

    await ensureInventoryMinimum({
      warehouseId: warehouseIdTanHung,
      productId: requireId(item.productId, "Tan Hung inventory product"),
      targetQuantity: item.quantity,
    });
  }

  const seedReceiptNote = "SEED_INITIAL_INVENTORY_BEN_NGHE";
  let importReceipt = await prisma.importReceipt.findFirst({
    where: {
      warehouseId: warehouseIdBenNghe,
      note: seedReceiptNote,
    },
    select: { id: true },
  });

  if (!importReceipt) {
    importReceipt = await prisma.importReceipt.create({
      data: {
        warehouseId: warehouseIdBenNghe,
        supplierId: supplierRoborockId,
        createdBy: warehouseUserId,
        note: seedReceiptNote,
      },
      select: { id: true },
    });
  }

  for (const item of importItems) {
    await prisma.importReceiptItem.upsert({
      where: {
        uq_receipt_product: {
          receiptId: importReceipt.id,
          productId: requireId(item.productId, "import receipt item product"),
        },
      },
      update: {
        quantity: item.quantity,
        importPrice: item.importPrice,
      },
      create: {
        receiptId: importReceipt.id,
        productId: item.productId,
        quantity: item.quantity,
        importPrice: item.importPrice,
      },
    });

    const existingReceiptTx = await prisma.inventoryTransaction.findFirst({
      where: {
        warehouseId: warehouseIdBenNghe,
        productId: item.productId,
        type: "GOODS_RECEIPT",
        importReceiptId: importReceipt.id,
      },
      select: { id: true },
    });

    if (!existingReceiptTx) {
      await prisma.inventoryTransaction.create({
        data: {
          warehouseId: warehouseIdBenNghe,
          productId: item.productId,
          type: "GOODS_RECEIPT",
          quantity: item.quantity,
          importReceiptId: importReceipt.id,
          createdBy: warehouseUserId,
        },
      });
    }
  }

  const transferItems = importItems.slice(0, 20);
  const seedTransferNote = "SEED_DEMO_TRANSFER_001";
  let transfer = await prisma.transferRequest.findFirst({
    where: {
      fromWarehouseId: warehouseIdBenNghe,
      toWarehouseId: warehouseIdTanHung,
      requestedBy: warehouseUserId,
      note: seedTransferNote,
    },
    select: { id: true },
  });

  if (!transfer) {
    transfer = await prisma.transferRequest.create({
      data: {
        fromWarehouseId: warehouseIdBenNghe,
        toWarehouseId: warehouseIdTanHung,
        requestedBy: warehouseUserId,
        approvedBy: requireId(userMap["ops@roborock.com"], "ops user"),
        receivedBy: requireId(userMap["supervisor.q7@roborock.com"], "supervisor q7 user"),
        status: "COMPLETED",
        completedAt: new Date("2026-01-01T08:00:00.000Z"),
        note: seedTransferNote,
      },
      select: { id: true },
    });
  }

  for (const item of transferItems) {
    await prisma.transferRequestItem.upsert({
      where: {
        uq_transfer_product: {
          requestId: transfer.id,
          productId: item.productId,
        },
      },
      update: { quantity: item.quantity },
      create: {
        requestId: transfer.id,
        productId: item.productId,
        quantity: item.quantity,
      },
    });

    const existingTransferOut = await prisma.inventoryTransaction.findFirst({
      where: {
        warehouseId: warehouseIdBenNghe,
        productId: item.productId,
        type: "TRANSFER_OUT",
        transferRequestId: transfer.id,
      },
      select: { id: true },
    });

    if (!existingTransferOut) {
      await prisma.inventoryTransaction.create({
        data: {
          warehouseId: warehouseIdBenNghe,
          productId: item.productId,
          type: "TRANSFER_OUT",
          quantity: item.quantity,
          transferRequestId: transfer.id,
          createdBy: warehouseUserId,
        },
      });
    }

    const existingTransferIn = await prisma.inventoryTransaction.findFirst({
      where: {
        warehouseId: warehouseIdTanHung,
        productId: item.productId,
        type: "TRANSFER_IN",
        transferRequestId: transfer.id,
      },
      select: { id: true },
    });

    if (!existingTransferIn) {
      await prisma.inventoryTransaction.create({
        data: {
          warehouseId: warehouseIdTanHung,
          productId: item.productId,
          type: "TRANSFER_IN",
          quantity: item.quantity,
          transferRequestId: transfer.id,
          createdBy: warehouseUserId,
        },
      });
    }
  }
  console.log("✅ Seed completed!");
  console.log("📋 Test accounts (password: 123456):");
  console.log("   admin@roborock.com      -> SYSTEM_ADMIN");
  console.log("   pm@roborock.com         -> PRODUCT_MANAGER");
  console.log("   ops@roborock.com        -> OPERATIONS_MANAGER");
  console.log("   bod@roborock.com        -> BOD");
  console.log("   supervisor.q1@roborock.com -> STORE_SUPERVISOR");
  console.log("   supervisor.q7@roborock.com -> STORE_SUPERVISOR");
  console.log("   pos.q1@roborock.com     -> POS_STAFF");
  console.log("   pos.q7@roborock.com     -> POS_STAFF");
  console.log("   service@roborock.com    -> CUSTOMER_SERVICE_STAFF");
  console.log("   warehouse@roborock.com  -> WAREHOUSE_STAFF");
  console.log("   warehouse.q1@roborock.com -> WAREHOUSE_STAFF (Quan 1)");
  console.log("   warehouse.q7@roborock.com -> WAREHOUSE_STAFF (Quan 7)");
  console.log("   tech@roborock.com       -> TECHNICAL_STAFF");
  console.log("   customer1@gmail.com     -> CUSTOMER");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
