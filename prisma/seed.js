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

  await prisma.sectionMedia.deleteMany({
    where: { sectionId: section.id },
  });

  await prisma.sectionItem.deleteMany({
    where: { sectionId: section.id },
  });

  if (Array.isArray(normalizedDefinition.media) && normalizedDefinition.media.length) {
    await prisma.sectionMedia.createMany({
      data: normalizedDefinition.media.map((item, index) => ({
        sectionId: section.id,
        role: item.role,
        mediaType: item.mediaType || "IMAGE",
        url: item.url,
        posterUrl: item.posterUrl || null,
        alt: item.alt || null,
        sortOrder: Number(item.sortOrder ?? index),
      })),
    });
  }

  if (Array.isArray(normalizedDefinition.items) && normalizedDefinition.items.length) {
    await prisma.sectionItem.createMany({
      data: normalizedDefinition.items.map((item, index) => ({
        sectionId: section.id,
        itemKey: item.itemKey || null,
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
      })),
    });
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
      href: "/products/roborock-saros-20-sonic",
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
      href: "/products/roborock-saros-20",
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
      "Đón đầu xu hướng làm sạch thông minh và hiệu quả, với hơn 15 triệu sản phẩm được bán ra trên 170 quốc gia, Roborock hiện đã được Euromonitor chứng nhận là thương hiệu robot hút bụi “bán chạy nhất trên toàn cầu”.",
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
        body: "Thành lập vào tháng 7 năm 2014, Roborock tập trung vào nghiên cứu, phát triển, sản xuất các sản phẩm robot hút bụi và máy hút bụi lau nhà, nhằm nâng cao chất lượng cuộc sống.",
      },
      {
        itemKey: "paragraph-2",
        body: "Đón đầu xu hướng làm sạch thông minh và hiệu quả, với hơn 15 triệu sản phẩm được bán ra trên 170 quốc gia, Roborock hiện đã được Euromonitor chứng nhận là thương hiệu robot hút bụi “bán chạy nhất trên toàn cầu”.",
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
        subtitle: "“Cải thiện chất lượng cuộc sống bằng những sản phẩm khác biệt”",
        body: "Chúng tôi trao cho mọi người quyền có cuộc sống tốt hơn bằng cách tạo ra các sản phẩm thể hiện sự đổi mới và xuất sắc về mặt kỹ thuật.",
      },
      {
        itemKey: "mission",
        title: "Sứ mệnh",
        subtitle: "“Trở thành công ty sáng tạo nhất thế giới”",
        body: "Chúng tôi muốn được biết đến là công ty công nghệ giúp cải thiện cuộc sống hàng ngày của mọi người thông qua sự đổi mới, kỹ thuật cao và thiết kế vượt trội.",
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
        body: "Tại Roborock, đổi mới là hành trình không bao giờ dừng lại. Chúng tôi không ngừng nỗ lực để biến ý tưởng sáng tạo thành các sản phẩm thực sự tuyệt vời cho khách hàng.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168460/roborock/db-media/anh-minh-hoa-4-8a8e1d462762.jpg",
        alt: "Đổi mới không ngừng tại Roborock",
      },
      {
        itemKey: "real-problem-solving",
        title: "Giải quyết vấn đề thực tế",
        body: "Chúng tôi tạo ra sản phẩm để giải quyết những vấn đề thực tế. Chúng tôi không phát triển tính năng chỉ vì có thể làm được mà luôn suy nghĩ cẩn thận để tạo ra sự khác biệt thực sự cho cuộc sống của mọi người.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168462/roborock/db-media/anh-minh-hoa-5-ff3ba7c4e212.jpg",
        alt: "Roborock giải quyết vấn đề thực tế",
      },
      {
        itemKey: "customer-first",
        title: "Khách hàng là trung tâm",
        body: "Công nghệ có thể khó tiếp cận với nhiều người. Dù chúng tôi làm gì, từ phát triển sản phẩm đến nội dung trên mạng xã hội, chúng tôi luôn đặt khách hàng lên hàng đầu để mọi người dễ dàng kết nối và hiểu cách chúng tôi có thể trợ giúp.",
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
        title: "— Richard Chang, CEO & Founder Roborock",
        body: "Tôi không có ý định tạo ra thương hiệu robot hút bụi riêng. Nhưng khi thấy không có robot hút bụi nào trên thị trường đáp ứng được mong muốn của người dùng, tôi cảm thấy cần phải thử tạo ra sản phẩm mới. May mắn thay, tôi đã tìm được những người có cùng tầm nhìn, và tầm nhìn đó làm nên thương hiệu Roborock.",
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
        body: "Beijing Roborock Technology Co., Ltd. (Roborock) được thành lập vào năm 2014. Vào tháng 9 năm 2014, chúng tôi nhận được sự rót vốn từ Xiaomi và trở thành một thành phần của đại gia đình Xiaomi ecological chain.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2016",
        badge: "2016",
        title: "Tháng 9 năm 2016",
        body: "Sản phẩm Mi Home robotic thế hệ đầu tiên được mở bán và trở thành sản phẩm máy hút bụi robot bán chạy nhất Trung Quốc.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2017",
        badge: "2017",
        title: "Ngày 19 tháng 9 năm 2017",
        body: "Vào ngày 19 tháng 9 năm 2017, chúng tôi cho ra đời sản phẩm thứ 2, Máy hút bụi Robot Roborock và mang lại doanh thu 1,6 triệu sau 4 tiếng đồng hồ mở bán.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2018",
        badge: "2018",
        title: "Năm 2018",
        body: "Roborock có mặt tại thị trường nhiều nước lớn châu Âu như Vương Quốc Anh, Đức,...",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168469/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-4-5cf0e202511f.jpg",
      },
      {
        itemKey: "2019",
        badge: "2019",
        title: "Năm 2019",
        body: "Roborock được bán tại Mỹ. Bên cạnh đó, công nghệ điều hướng laser khi quét và lau trên sản phẩm S6 của Roborock đoạt giải thiết kế kiệt xuất tại giải IF Design Award 2019 được tổ chức tại Đức.",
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

const INTRODUCE_SECTION_DEFINITIONS_V2 = [
  {
    pageKey: "introduce",
    sectionKey: "hero",
    sortOrder: 10,
    eyebrow: "Roborock Vietnam",
    title: "Giới Thiệu",
    description:
      "Đón đầu xu hướng làm sạch thông minh và hiệu quả, với hơn 15 triệu sản phẩm được bán ra trên 170 quốc gia, Roborock hiện đã được Euromonitor chứng nhận là thương hiệu robot hút bụi “bán chạy nhất trên toàn cầu”.",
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
        body: "Thành lập vào tháng 7 năm 2014, Roborock tập trung vào nghiên cứu, phát triển, sản xuất các sản phẩm robot hút bụi và máy hút bụi lau nhà, nhằm nâng cao chất lượng cuộc sống.",
      },
      {
        itemKey: "paragraph-2",
        body: "Đón đầu xu hướng làm sạch thông minh và hiệu quả, với hơn 15 triệu sản phẩm được bán ra trên 170 quốc gia, Roborock hiện đã được Euromonitor chứng nhận là thương hiệu robot hút bụi “bán chạy nhất trên toàn cầu”.",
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
        subtitle: "“Cải thiện chất lượng cuộc sống bằng những sản phẩm khác biệt”",
        body: "Chúng tôi trao cho mọi người quyền có cuộc sống tốt hơn bằng cách tạo ra các sản phẩm thể hiện sự đổi mới và xuất sắc về mặt kỹ thuật.",
      },
      {
        itemKey: "mission",
        title: "Sứ mệnh",
        subtitle: "“Trở thành công ty sáng tạo nhất thế giới”",
        body: "Chúng tôi muốn được biết đến là công ty công nghệ giúp cải thiện cuộc sống hằng ngày của mọi người thông qua sự đổi mới, kỹ thuật cao và thiết kế vượt trội.",
      },
    ],
  },
  {
    pageKey: "introduce",
    sectionKey: "core-values",
    sortOrder: 40,
    eyebrow: "Roborock",
    title: "Giá trị cốt lõi",
    description:
      "Những nguyên tắc tạo nên văn hóa đổi mới và trải nghiệm nhất quán của Roborock trên toàn cầu.",
    items: [
      {
        itemKey: "innovation",
        title: "Đổi mới không ngừng",
        body: "Tại Roborock, đổi mới là hành trình không bao giờ dừng lại. Chúng tôi không ngừng nỗ lực để biến ý tưởng sáng tạo thành các sản phẩm thực sự tuyệt vời cho khách hàng.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168460/roborock/db-media/anh-minh-hoa-4-8a8e1d462762.jpg",
        alt: "Đổi mới không ngừng tại Roborock",
      },
      {
        itemKey: "real-problem-solving",
        title: "Giải quyết vấn đề thực tế",
        body: "Chúng tôi tạo ra sản phẩm để giải quyết những vấn đề thực tế. Chúng tôi không phát triển tính năng chỉ vì có thể làm được mà luôn suy nghĩ cẩn thận để tạo ra sự khác biệt thực sự cho cuộc sống của mọi người.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168462/roborock/db-media/anh-minh-hoa-5-ff3ba7c4e212.jpg",
        alt: "Roborock giải quyết vấn đề thực tế",
      },
      {
        itemKey: "customer-first",
        title: "Khách hàng là trung tâm",
        body: "Công nghệ có thể khó tiếp cận với nhiều người. Dù chúng tôi làm gì, từ phát triển sản phẩm đến nội dung trên mạng xã hội, chúng tôi luôn đặt khách hàng lên hàng đầu để mọi người dễ dàng kết nối và hiểu cách chúng tôi có thể trợ giúp.",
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
        title: "— Richard Chang, CEO & Founder Roborock",
        body: "Tôi không có ý định tạo ra thương hiệu robot hút bụi riêng. Nhưng khi thấy không có robot hút bụi nào trên thị trường đáp ứng được mong muốn của người dùng, tôi cảm thấy cần phải thử tạo ra sản phẩm mới. May mắn thay, tôi đã tìm được những người có cùng tầm nhìn, và tầm nhìn đó làm nên thương hiệu Roborock.",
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
        body: "Beijing Roborock Technology Co., Ltd. (Roborock) được thành lập vào năm 2014. Vào tháng 9 năm 2014, chúng tôi nhận được sự rót vốn từ Xiaomi và trở thành một thành phần của đại gia đình Xiaomi ecological chain.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2016",
        badge: "2016",
        title: "Tháng 9 năm 2016",
        body: "Sản phẩm Mi Home robotic thế hệ đầu tiên được mở bán và trở thành sản phẩm máy hút bụi robot bán chạy nhất Trung Quốc.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2017",
        badge: "2017",
        title: "Ngày 19 tháng 9 năm 2017",
        body: "Vào ngày 19 tháng 9 năm 2017, chúng tôi cho ra đời sản phẩm thứ 2, Máy hút bụi Robot Roborock và mang lại doanh thu 1,6 triệu sau 4 tiếng đồng hồ mở bán.",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168466/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-2-d8d977591cbb.jpg",
      },
      {
        itemKey: "2018",
        badge: "2018",
        title: "Năm 2018",
        body: "Roborock có mặt tại thị trường nhiều nước lớn châu Âu như Vương Quốc Anh, Đức,...",
        imageUrl: "https://res.cloudinary.com/dklotqbdy/image/upload/v1783168469/roborock/db-media/roborock-hanh-trinh-10-nam-milestones-4-5cf0e202511f.jpg",
      },
      {
        itemKey: "2019",
        badge: "2019",
        title: "Năm 2019",
        body: "Roborock được bán tại Mỹ. Bên cạnh đó, công nghệ điều hướng laser khi quét và lau trên sản phẩm S6 của Roborock đoạt giải thiết kế kiệt xuất tại giải IF Design Award 2019 được tổ chức tại Đức.",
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
    description:
      "Từ thiết kế công nghiệp đến trải nghiệm sử dụng, Roborock liên tục được ghi nhận bởi các tổ chức quốc tế uy tín.",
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
      warrantyMonths: null,
      status: product.available === false ? "INACTIVE" : "ACTIVE",
    };

    const existingProduct = await prisma.product.findUnique({
      where: { slug: product.slug },
      select: { id: true },
    });

    const savedProduct = existingProduct
      ? await prisma.product.update({
          where: { id: existingProduct.id },
          data: productData,
          select: { id: true },
        })
      : await prisma.product.create({
          data: productData,
          select: { id: true },
        });

    await prisma.productImage.deleteMany({
      where: { productId: savedProduct.id },
    });

    await prisma.productVariant.deleteMany({
      where: { productId: savedProduct.id },
    });

    if (images.length) {
      await prisma.productImage.createMany({
        data: images.map((image) => ({
          productId: savedProduct.id,
          imageUrl: image.imageUrl,
          alt: image.alt,
          role: image.role,
          isPrimary: image.isPrimary,
          sortOrder: image.sortOrder,
        })),
      });
    }

    if (variants.length) {
      await prisma.productVariant.createMany({
        data: variants.map((variant) => ({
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
      });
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

  await prisma.sectionMedia.deleteMany({
    where: { sectionId: shopTheLookSection.id },
  });

  await prisma.sectionItem.deleteMany({
    where: { sectionId: shopTheLookSection.id },
  });

  await prisma.sectionMedia.create({
    data: {
      sectionId: shopTheLookSection.id,
      role: "image",
      mediaType: "IMAGE",
      url: homeShopTheLookSection.imageUrl,
      alt: homeShopTheLookSection.imageAlt,
      sortOrder: 0,
    },
  });

  await prisma.sectionItem.createMany({
    data: homeShopTheLookSection.items.map((item, index) => ({
      sectionId: shopTheLookSection.id,
      itemKey: item.itemKey,
      title: item.title,
      subtitle: item.subtitle,
      href: item.href,
      badge: item.badge,
      imageUrl: item.imageUrl,
      thumbUrl: item.thumbUrl,
      alt: item.alt,
      xPosition: item.xPosition,
      yPosition: item.yPosition,
      metadata: item.metadata,
      sortOrder: index,
      isActive: true,
    })),
  });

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

  await prisma.sectionMedia.deleteMany({
    where: { sectionId: roborockAppSection.id },
  });

  await prisma.sectionItem.deleteMany({
    where: { sectionId: roborockAppSection.id },
  });

  await prisma.sectionMedia.create({
    data: {
      sectionId: roborockAppSection.id,
      role: "image",
      mediaType: "IMAGE",
      url: homeRoborockAppSection.imageUrl,
      alt: homeRoborockAppSection.imageAlt,
      sortOrder: 0,
    },
  });

  await prisma.sectionItem.createMany({
    data: homeRoborockAppSection.items.map((item, index) => ({
      sectionId: roborockAppSection.id,
      itemKey: item.itemKey,
      title: item.title,
      subtitle: item.subtitle,
      imageUrl: item.imageUrl,
      alt: item.alt,
      sortOrder: index,
      isActive: true,
    })),
  });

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

  await prisma.order.deleteMany({
    where: {
      note: {
        startsWith: "[seed-online-order]",
      },
    },
  });

  const demoOnlineOrders = [
    {
      customerEmail: "customer1@gmail.com",
      branchName: "Chi Nhánh Quận 1",
      status: "PENDING_CONFIRMATION",
      paymentMethod: "COD",
      paymentStatus: "PENDING",
      shippingFee: 30000,
      shippingAddress:
        "Nguyen Van A | 0901111222 | Chung cư Landmark | 123 Nguyễn Huệ, Quận 1, Hồ Chí Minh",
      note: "[seed-online-order] Đơn chờ xác nhận cho customer1",
      createdAt: orderDateOffset(4),
      items: [
        { slug: "roborock-f25-rt-gen-2", quantity: 1, price: 7490000 },
        { slug: "roborock-h60-hub-ultra", quantity: 1, price: 11990000 },
      ],
    },
    {
      customerEmail: "customer1@gmail.com",
      branchName: "Chi Nhánh Quận 7",
      status: "SHIPPING",
      paymentMethod: "VNPAY",
      paymentStatus: "SUCCEEDED",
      shippingFee: 35000,
      shippingProvider: "GHN",
      shippingOrderCode: "GHN-DEMO-1002",
      trackingNumber: "GHN1002",
      trackingUrl: "https://roborock.com.vn/orders/1002",
      shippingAddress:
        "Nguyen Van A | 0901111222 | Nhà riêng | 88 Nguyễn Thị Thập, Quận 7, Hồ Chí Minh",
      note: "[seed-online-order] Đơn đang giao cho customer1",
      createdAt: orderDateOffset(2),
      shippedAt: orderDateOffset(1),
      items: [{ slug: "roborock-qrevo-edge-2", quantity: 1, price: 24990000 }],
    },
    {
      customerEmail: "customer2@gmail.com",
      branchName: "Chi Nhánh Quận 1",
      status: "DELIVERED",
      paymentMethod: "BANK_TRANSFER",
      paymentStatus: "SUCCEEDED",
      shippingFee: 25000,
      shippingProvider: "GHTK",
      shippingOrderCode: "GHTK-DEMO-2001",
      trackingNumber: "GHTK2001",
      trackingUrl: "https://roborock.com.vn/orders/2001",
      shippingAddress:
        "Tran Thi B | 0903333444 | Văn phòng | 12 Lê Lợi, Quận 1, Hồ Chí Minh",
      note: "[seed-online-order] Đơn hoàn tất cho customer2",
      createdAt: orderDateOffset(8),
      deliveredAt: orderDateOffset(5),
      items: [{ slug: "roborock-f25-gen-2", quantity: 1, price: 9490000 }],
    },
  ];

  for (const demoOrder of demoOnlineOrders) {
    const customerId = userMap[demoOrder.customerEmail];
    const branchId = branchMap[demoOrder.branchName];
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
    const createdDate = new Date(demoOrder.createdAt);
    const datePart = [
      createdDate.getFullYear(),
      String(createdDate.getMonth() + 1).padStart(2, "0"),
      String(createdDate.getDate()).padStart(2, "0"),
    ].join("");
    const orderSequence = demoOnlineOrders.indexOf(demoOrder) + 1;
    const orderCode = `RBV-${datePart}-${String(orderSequence).padStart(6, "0")}`;

    const order = await prisma.order.create({
      data: {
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
        shippedAt: demoOrder.shippedAt || null,
        deliveredAt: demoOrder.deliveredAt || null,
        createdAt: demoOrder.createdAt,
        items: {
          create: items,
        },
        payments: {
          create: {
            method: demoOrder.paymentMethod,
            amount: totalAmount,
            status: demoOrder.paymentStatus,
            paidAt: demoOrder.paymentStatus === "SUCCEEDED" ? demoOrder.createdAt : null,
          },
        },
        statusHistories: {
          create: {
            oldStatus: null,
            newStatus: demoOrder.status,
            changedBy,
            changedAt: demoOrder.createdAt,
          },
        },
      },
    });

    if (demoOrder.status === "SHIPPING" || demoOrder.status === "DELIVERED") {
      await prisma.orderStatusHistory.create({
        data: {
          orderId: order.id,
          oldStatus: "PENDING_CONFIRMATION",
          newStatus: demoOrder.status,
          changedBy,
          changedAt: demoOrder.shippedAt || demoOrder.deliveredAt || demoOrder.createdAt,
        },
      });
    }
  }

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
