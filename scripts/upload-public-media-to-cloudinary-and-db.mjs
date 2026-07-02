import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { cloudinary } from "../src/config/cloudinary.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");
const fePublicDir = path.join(repoRoot, "roborock_fe", "public");
const manifestPath = path.join(fePublicDir, "migrated-builder-assets.manifest.json");
const sourcesPath = path.join(fePublicDir, "migrated-builder-assets.sources.json");

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error("Missing DIRECT_URL or DATABASE_URL");

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const mediaExtensions = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".ico",
  ".mp4",
  ".webm",
  ".mov",
]);

const imageExtensions = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".ico"]);
const videoExtensions = new Set([".mp4", ".webm", ".mov"]);

const mimeByExt = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

const OFFICIAL_HOME_HERO_MEDIA = {
  imageUrl:
    "https://roborock.com.vn/cdn/shop/files/1800_x_1013_4cb7f4a8-7358-49e1-a0fd-3b4d54b70b67.jpg?v=1779678340",
  videoUrl:
    "https://roborock.com.vn/cdn/shop/videos/c/vp/312177d5d70c4b0e93479f2be79f7baa/312177d5d70c4b0e93479f2be79f7baa.HD-1080p-7.2Mbps-82170092.mp4?v=0",
  posterUrl:
    "https://roborock.com.vn/cdn/shop/files/preview_images/312177d5d70c4b0e93479f2be79f7baa.thumbnail.0000000000.jpg?v=1776754705&width=3840",
};

function toPublicPath(absPath) {
  return `/${path.relative(fePublicDir, absPath).replaceAll(path.sep, "/")}`;
}

function toLocalPath(absPath) {
  return path.relative(repoRoot, absPath).replaceAll(path.sep, "/");
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function listMediaFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listMediaFiles(absPath));
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (mediaExtensions.has(ext)) files.push(absPath);
  }

  return files.sort((a, b) => toPublicPath(a).localeCompare(toPublicPath(b)));
}

function buildManifestByPublicPath(manifest) {
  const byPublicPath = new Map();
  Object.entries(manifest).forEach(([builderUrl, item]) => {
    if (!item?.publicPath) return;
    byPublicPath.set(item.publicPath, { builderUrl, ...item });
  });
  return byPublicPath;
}

function buildSourcesByPublicPath(manifest, sources) {
  const refs = new Map();
  Object.entries(sources).forEach(([builderUrl, sourceRefs]) => {
    const publicPath = manifest[builderUrl]?.publicPath;
    if (!publicPath) return;
    refs.set(publicPath, sourceRefs);
  });
  return refs;
}

function cloudinaryPublicId(publicPath) {
  const withoutSlash = publicPath.replace(/^\//, "");
  const parsed = path.posix.parse(withoutSlash);
  return `roborock/public/${parsed.dir}/${parsed.name}`.replaceAll("//", "/");
}

async function uploadIfNeeded(filePath, publicPath, mediaType, manifestItem) {
  if (manifestItem?.cloudinaryUrl) {
    return {
      cloudinaryUrl: manifestItem.cloudinaryUrl,
      publicId: manifestItem.publicId || null,
      width: manifestItem.width || null,
      height: manifestItem.height || null,
      bytes: manifestItem.bytes || manifestItem.size || null,
    };
  }

  const publicId = cloudinaryPublicId(publicPath);
  const resourceType = mediaType === "VIDEO" ? "video" : "image";

  try {
    const existing = await cloudinary.api.resource(publicId, { resource_type: resourceType });
    return {
      cloudinaryUrl: existing.secure_url,
      publicId,
      width: existing.width || null,
      height: existing.height || null,
      bytes: existing.bytes || null,
    };
  } catch {}

  const result = await cloudinary.uploader.upload(filePath, {
    public_id: publicId,
    resource_type: resourceType,
    overwrite: false,
  });

  return {
    cloudinaryUrl: result.secure_url,
    publicId: result.public_id,
    width: result.width || null,
    height: result.height || null,
    bytes: result.bytes || null,
  };
}

function sectionKeyFromSourceRefs(sourceRefs = []) {
  const file = sourceRefs[0]?.file || "";
  const base = path.basename(file).replace(/\.(jsx|js|tsx|ts)$/i, "");
  const component = base
    .replace(/Section$/i, "")
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .toLowerCase();

  if (file.includes("/home/")) return `home.${component}`;
  if (file.includes("/introduce/")) return `introduce.${component}`;
  if (file.includes("/store/")) return `store.${component}`;
  if (file.includes("/products/")) return `products.${component}`;
  if (file.includes("/layout/")) return `layout.${component}`;
  if (file.includes("/cart/")) return `cart.${component}`;
  return null;
}

function assetByPublicPath(assets, publicPath) {
  return assets.find((asset) => asset.publicPath === publicPath);
}

function firstAssetBySource(assets, pattern, options = {}) {
  const candidates = assets.filter((asset) => {
    if (asset.mediaType !== (options.mediaType || "IMAGE")) return false;
    return (asset.sourceRefs || []).some((ref) => ref.file?.includes(pattern));
  });

  return candidates.sort((a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0))[0] || null;
}

async function upsertMediaAsset(asset) {
  return prisma.mediaAsset.upsert({
    where: { publicPath: asset.publicPath },
    update: asset,
    create: asset,
  });
}

function pageSectionKeyParts(sectionKey) {
  const normalizedKey = String(sectionKey || "").trim();
  const separatorIndex = normalizedKey.indexOf(".");
  if (separatorIndex <= 0 || separatorIndex === normalizedKey.length - 1) {
    return { pageKey: normalizedKey, key: "" };
  }

  return {
    pageKey: normalizedKey.slice(0, separatorIndex),
    key: normalizedKey.slice(separatorIndex + 1),
  };
}

async function upsertPageSectionMedia(sectionKey, asset, role = "image") {
  const { pageKey, key } = pageSectionKeyParts(sectionKey);
  if (!pageKey || !key || !asset) return;

  await prisma.$transaction(async (tx) => {
    const page = await tx.page.upsert({
      where: { key: pageKey },
      update: {},
      create: { key: pageKey, title: pageKey, status: "PUBLISHED" },
    });

    const section = await tx.pageSection.upsert({
      where: { uq_page_section_key: { pageId: page.id, sectionKey: key } },
      update: { isActive: true },
      create: { pageId: page.id, sectionKey: key, isActive: true },
    });

    const existing = await tx.sectionMedia.findFirst({
      where: { sectionId: section.id, role },
    });

    const data = {
      sectionId: section.id,
      role,
      mediaType: asset.mediaType,
      url: asset.cloudinaryUrl,
      posterUrl: asset.posterUrl || null,
      alt: asset.fileName,
      width: asset.width || null,
      height: asset.height || null,
      sortOrder: 0,
    };

    if (existing) await tx.sectionMedia.update({ where: { id: existing.id }, data });
    else await tx.sectionMedia.create({ data });
  });
}

async function upsertClientBanner(pageKey, asset, sortOrder = 0) {
  if (!asset) return;
  const title = `${pageKey} banner`;
  const existing = await prisma.clientBanner.findFirst({
    where: { pageKey, title, deletedAt: null },
  });

  const data = {
    pageKey,
    title,
    desktopImageUrl: asset.cloudinaryUrl,
    mobileImageUrl: asset.cloudinaryUrl,
    alt: title,
    sortOrder,
    status: "ACTIVE",
  };

  if (existing) await prisma.clientBanner.update({ where: { id: existing.id }, data });
  else await prisma.clientBanner.create({ data });
}

async function upsertClientVideo(videoAsset, posterAsset) {
  if (!videoAsset) return;
  const existing = await prisma.clientVideo.findFirst({
    where: { sectionKey: "home.hero", deletedAt: null },
  });

  const data = {
    pageKey: "home",
    sectionKey: "home.hero",
    title: "Roborock hero video",
    description: "Homepage hero video uploaded from frontend public assets.",
    videoUrl: videoAsset.cloudinaryUrl,
    posterUrl: posterAsset?.cloudinaryUrl || null,
    autoplay: true,
    muted: true,
    loop: true,
    sortOrder: 0,
    status: "ACTIVE",
  };

  if (existing) await prisma.clientVideo.update({ where: { id: existing.id }, data });
  else await prisma.clientVideo.create({ data });
}

async function syncOfficialHomeHeroMedia() {
  const page = await prisma.page.upsert({
    where: { key: "home" },
    update: {},
    create: { key: "home", title: "home", status: "PUBLISHED" },
  });

  const section = await prisma.pageSection.upsert({
    where: {
      uq_page_section_key: {
        pageId: page.id,
        sectionKey: "hero",
      },
    },
    update: { isActive: true },
    create: {
      pageId: page.id,
      sectionKey: "hero",
      isActive: true,
    },
  });

  const bannerData = {
    pageKey: "home",
    title: "home banner",
    desktopImageUrl: OFFICIAL_HOME_HERO_MEDIA.imageUrl,
    mobileImageUrl: OFFICIAL_HOME_HERO_MEDIA.imageUrl,
    alt: "Roborock home hero banner",
    sortOrder: 0,
    status: "ACTIVE",
    deletedAt: null,
  };

  const existingBanner = await prisma.clientBanner.findFirst({
    where: { pageKey: "home", title: "home banner", deletedAt: null },
  });

  if (existingBanner) await prisma.clientBanner.update({ where: { id: existingBanner.id }, data: bannerData });
  else await prisma.clientBanner.create({ data: bannerData });

  const imageMedia = await prisma.sectionMedia.findFirst({
    where: { sectionId: section.id, role: "image" },
  });

  const imageData = {
    sectionId: section.id,
    role: "image",
    mediaType: "IMAGE",
    url: OFFICIAL_HOME_HERO_MEDIA.imageUrl,
    posterUrl: null,
    alt: "Roborock home hero banner",
    width: 1800,
    height: 1013,
    sortOrder: 0,
  };

  if (imageMedia) await prisma.sectionMedia.update({ where: { id: imageMedia.id }, data: imageData });
  else await prisma.sectionMedia.create({ data: imageData });

  const videoMedia = await prisma.sectionMedia.findFirst({
    where: { sectionId: section.id, role: "video" },
  });

  const videoData = {
    sectionId: section.id,
    role: "video",
    mediaType: "VIDEO",
    url: OFFICIAL_HOME_HERO_MEDIA.videoUrl,
    posterUrl: OFFICIAL_HOME_HERO_MEDIA.posterUrl,
    alt: "Roborock home hero video",
    width: 1920,
    height: 1080,
    sortOrder: 1,
  };

  if (videoMedia) await prisma.sectionMedia.update({ where: { id: videoMedia.id }, data: videoData });
  else await prisma.sectionMedia.create({ data: videoData });

  const existingVideo = await prisma.clientVideo.findFirst({
    where: { sectionKey: "home.hero", deletedAt: null },
  });

  const clientVideoData = {
    pageKey: "home",
    sectionKey: "home.hero",
    title: "Roborock official hero video",
    description: "Official homepage hero video synchronized from roborock.com.vn.",
    videoUrl: OFFICIAL_HOME_HERO_MEDIA.videoUrl,
    posterUrl: OFFICIAL_HOME_HERO_MEDIA.posterUrl,
    autoplay: true,
    muted: true,
    loop: true,
    sortOrder: 1,
    status: "ACTIVE",
    deletedAt: null,
  };

  if (existingVideo) await prisma.clientVideo.update({ where: { id: existingVideo.id }, data: clientVideoData });
  else await prisma.clientVideo.create({ data: clientVideoData });
}

async function mapCategoryMedia(assets) {
  const robotHero = firstAssetBySource(assets, "RobotHutBuiSection") || firstAssetBySource(assets, "products/[slug]/page.jsx");
  const productLanding = firstAssetBySource(assets, "BrandSlideshow");

  const robot = await prisma.category.findUnique({ where: { slug: "robot-hut-bui" } });
  if (robot && robotHero) {
    await prisma.category.update({
      where: { id: robot.id },
      data: {
        imageUrl: robotHero.cloudinaryUrl,
        heroImageUrl: robotHero.cloudinaryUrl,
        heroAlt: "Robot hút bụi Roborock",
      },
    });
  }

  const accessory = await prisma.category.findUnique({ where: { slug: "phu-kien" } });
  if (accessory && productLanding) {
    await prisma.category.update({
      where: { id: accessory.id },
      data: {
        imageUrl: productLanding.cloudinaryUrl,
        heroImageUrl: productLanding.cloudinaryUrl,
        heroAlt: "Phụ kiện Roborock",
      },
    });
  }
}

async function mapProductImages(assets) {
  const productAssets = assets.filter((asset) => {
    if (asset.mediaType !== "IMAGE") return false;
    return (asset.sourceRefs || []).some((ref) => (
      ref.file?.includes("ProductCatalogSection") ||
      ref.file?.includes("MegaMenu") ||
      ref.file?.includes("cartData")
    ));
  });

  if (!productAssets.length) return;

  const products = await prisma.product.findMany({
    where: { deletedAt: null },
    orderBy: { id: "asc" },
  });

  for (const [index, product] of products.entries()) {
    const asset = productAssets[index % productAssets.length];
    await prisma.product.update({
      where: { id: product.id },
      data: { thumbnail: asset.cloudinaryUrl },
    });

    const existing = await prisma.productImage.findFirst({
      where: { productId: product.id, imageUrl: asset.cloudinaryUrl, deletedAt: null },
    });

    const data = {
      productId: product.id,
      imageUrl: asset.cloudinaryUrl,
      alt: product.name,
      role: "THUMBNAIL",
      isPrimary: true,
      width: asset.width || null,
      height: asset.height || null,
      sortOrder: 0,
      deletedAt: null,
    };

    await prisma.productImage.updateMany({
      where: { productId: product.id, isPrimary: true, deletedAt: null },
      data: { isPrimary: false, role: "GALLERY" },
    });

    if (existing) await prisma.productImage.update({ where: { id: existing.id }, data });
    else await prisma.productImage.create({ data });
  }
}

async function mapSections(assets) {
  const usedAssets = assets.filter((asset) => asset.mediaType === "IMAGE" && asset.sourceRefs?.length);
  for (const asset of usedAssets) {
    const sectionKey = sectionKeyFromSourceRefs(asset.sourceRefs);
    if (!sectionKey) continue;
    await upsertPageSectionMedia(sectionKey, asset, "image");
  }
}

async function main() {
  const manifest = await readJson(manifestPath, {});
  const sources = await readJson(sourcesPath, {});
  const manifestByPublicPath = buildManifestByPublicPath(manifest);
  const sourcesByPublicPath = buildSourcesByPublicPath(manifest, sources);
  const files = await listMediaFiles(fePublicDir);
  const uploadedAssets = [];

  console.log(`Found ${files.length} public media files.`);

  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    const publicPath = toPublicPath(filePath);
    const localPath = toLocalPath(filePath);
    const stat = await fs.stat(filePath);
    const mediaType = videoExtensions.has(ext) ? "VIDEO" : "IMAGE";
    if (!imageExtensions.has(ext) && !videoExtensions.has(ext)) continue;

    const manifestItem = manifestByPublicPath.get(publicPath);
    const upload = await uploadIfNeeded(filePath, publicPath, mediaType, manifestItem);
    const asset = await upsertMediaAsset({
      publicPath,
      localPath,
      fileName: path.basename(filePath),
      mediaType,
      mimeType: mimeByExt[ext] || null,
      sizeBytes: upload.bytes || stat.size,
      width: upload.width,
      height: upload.height,
      cloudinaryUrl: upload.cloudinaryUrl,
      publicId: upload.publicId,
      sourceRefs: sourcesByPublicPath.get(publicPath) || [],
    });

    uploadedAssets.push(asset);
    console.log(`${mediaType} ${publicPath} -> ${asset.cloudinaryUrl}`);
  }

  const heroVideo = assetByPublicPath(uploadedAssets, "/videos/roborock-hero.mp4");
  const heroPoster = assetByPublicPath(uploadedAssets, "/images/roborock-hero-poster.jpg");
  if (heroVideo) heroVideo.posterUrl = heroPoster?.cloudinaryUrl || null;

  await upsertClientVideo(heroVideo, heroPoster);
  await mapSections(uploadedAssets);
  await mapCategoryMedia(uploadedAssets);
  await mapProductImages(uploadedAssets);

  await upsertClientBanner("home", firstAssetBySource(uploadedAssets, "FeatureSection"), 0);
  await upsertClientBanner("introduce", firstAssetBySource(uploadedAssets, "IntroBannerSection"), 0);
  await upsertClientBanner("product", firstAssetBySource(uploadedAssets, "RobotHutBuiSection"), 0);
  await upsertClientBanner("store", firstAssetBySource(uploadedAssets, "StoreIntroSection"), 0);
  await syncOfficialHomeHeroMedia();

  const summary = {
    mediaAssets: await prisma.mediaAsset.count(),
    clientBanners: await prisma.clientBanner.count({ where: { deletedAt: null } }),
    clientVideos: await prisma.clientVideo.count({ where: { deletedAt: null } }),
    sectionMedia: await prisma.sectionMedia.count(),
    productImages: await prisma.productImage.count({ where: { deletedAt: null } }),
  };

  console.log("Media migration complete:", summary);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
