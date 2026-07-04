import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { cloudinary } from "../src/config/cloudinary.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const manifestPath = path.join(repoRoot, "prisma", "db-media.manifest.json");

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Missing DIRECT_URL or DATABASE_URL in .env");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const videoExtensions = new Set([".mp4", ".webm", ".mov", ".m4v"]);
const remoteHostPrefixes = [
  "https://roborock.com.vn/cdn/shop/",
  "http://roborock.com.vn/cdn/shop/",
];

function isRemoteRoborockUrl(value) {
  const normalized = String(value || "").trim();
  return remoteHostPrefixes.some((prefix) => normalized.startsWith(prefix));
}

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function extensionFromUrl(value) {
  const parsed = parseUrl(value);
  return path.posix.extname(parsed?.pathname || "").toLowerCase();
}

function mediaTypeFromUrl(value) {
  return videoExtensions.has(extensionFromUrl(value)) ? "VIDEO" : "IMAGE";
}

function mimeTypeFromUrl(value) {
  const ext = extensionFromUrl(value);
  if (videoExtensions.has(ext)) {
    if (ext === ".mov") return "video/quicktime";
    if (ext === ".webm") return "video/webm";
    return "video/mp4";
  }
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".avif") return "image/avif";
  return "image/jpeg";
}

function fileNameFromUrl(value) {
  const parsed = parseUrl(value);
  return path.posix.basename(parsed?.pathname || "") || `asset${extensionFromUrl(value) || ""}`;
}

function publicIdForUrl(value) {
  const parsed = parseUrl(value);
  const base = path.posix.basename(parsed?.pathname || "", extensionFromUrl(value)) || "asset";
  const slug = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "asset";
  const hash = crypto.createHash("sha1").update(String(value)).digest("hex").slice(0, 12);
  return `roborock/db-media/${slug}-${hash}`;
}

async function readManifest() {
  try {
    return JSON.parse(await fs.readFile(manifestPath, "utf8"));
  } catch {
    return {};
  }
}

async function writeManifest(manifest) {
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

async function uploadRemoteAsset(sourceUrl) {
  const mediaType = mediaTypeFromUrl(sourceUrl);
  const publicId = publicIdForUrl(sourceUrl);
  const resourceType = mediaType === "VIDEO" ? "video" : "image";

  try {
    const existing = await cloudinary.api.resource(publicId, { resource_type: resourceType });
    return {
      cloudinaryUrl: existing.secure_url,
      publicId,
      width: existing.width || null,
      height: existing.height || null,
      bytes: existing.bytes || null,
      mediaType,
      mimeType: mimeTypeFromUrl(sourceUrl),
    };
  } catch {}

  const result = await cloudinary.uploader.upload(sourceUrl, {
    public_id: publicId,
    resource_type: resourceType,
    overwrite: false,
    unique_filename: false,
    use_filename: false,
  });

  return {
    cloudinaryUrl: result.secure_url,
    publicId: result.public_id,
    width: result.width || null,
    height: result.height || null,
    bytes: result.bytes || null,
    mediaType,
    mimeType: mimeTypeFromUrl(sourceUrl),
  };
}

async function ensureMediaAsset(sourceUrl, manifest, sourceRef) {
  const manifestItem = manifest[sourceUrl];
  let uploaded;

  if (manifestItem?.cloudinaryUrl) {
    uploaded = {
      cloudinaryUrl: manifestItem.cloudinaryUrl,
      publicId: manifestItem.publicId || null,
      width: manifestItem.width || null,
      height: manifestItem.height || null,
      bytes: manifestItem.bytes || null,
      mediaType: manifestItem.mediaType || mediaTypeFromUrl(sourceUrl),
      mimeType: manifestItem.mimeType || mimeTypeFromUrl(sourceUrl),
    };
  } else {
    uploaded = await uploadRemoteAsset(sourceUrl);
    manifest[sourceUrl] = {
      cloudinaryUrl: uploaded.cloudinaryUrl,
      publicId: uploaded.publicId,
      width: uploaded.width,
      height: uploaded.height,
      bytes: uploaded.bytes,
      mediaType: uploaded.mediaType,
      mimeType: uploaded.mimeType,
      uploadedAt: new Date().toISOString(),
    };
    await writeManifest(manifest);
  }

  await prisma.mediaAsset.upsert({
    where: { publicPath: sourceUrl },
    update: {
      localPath: null,
      fileName: fileNameFromUrl(sourceUrl),
      mediaType: uploaded.mediaType,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.bytes,
      width: uploaded.width,
      height: uploaded.height,
      cloudinaryUrl: uploaded.cloudinaryUrl,
      publicId: uploaded.publicId,
      sourceRefs: [sourceRef],
    },
    create: {
      publicPath: sourceUrl,
      localPath: null,
      fileName: fileNameFromUrl(sourceUrl),
      mediaType: uploaded.mediaType,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.bytes,
      width: uploaded.width,
      height: uploaded.height,
      cloudinaryUrl: uploaded.cloudinaryUrl,
      publicId: uploaded.publicId,
      sourceRefs: [sourceRef],
    },
  });

  return uploaded;
}

function createContext(table, id, field) {
  return { table, id, field };
}

async function migrateField(table, rows, getValue, applyUpdate, manifest, stats, fieldName) {
  for (const row of rows) {
    const currentUrl = getValue(row);
    if (!isRemoteRoborockUrl(currentUrl)) continue;

    const uploaded = await ensureMediaAsset(
      currentUrl,
      manifest,
      createContext(table, row.id, fieldName),
    );

    await applyUpdate(row, uploaded.cloudinaryUrl);
    stats.updated += 1;
    console.log(`${table}#${row.id}.${fieldName} -> ${uploaded.cloudinaryUrl}`);
  }
}

async function main() {
  const manifest = await readManifest();
  const stats = { updated: 0 };

  const [
    categories,
    products,
    productImages,
    productVariants,
    branchImages,
    articles,
    clientBanners,
    clientVideos,
    sectionItems,
    sectionMedia,
  ] = await Promise.all([
    prisma.category.findMany({ select: { id: true, imageUrl: true, heroImageUrl: true } }),
    prisma.product.findMany({ select: { id: true, thumbnail: true } }),
    prisma.productImage.findMany({ select: { id: true, imageUrl: true } }),
    prisma.productVariant.findMany({ select: { id: true, thumbnail: true } }),
    prisma.branchImage.findMany({ select: { id: true, imageUrl: true } }),
    prisma.article.findMany({ select: { id: true, thumbnail: true } }),
    prisma.clientBanner.findMany({ select: { id: true, desktopImageUrl: true, mobileImageUrl: true } }),
    prisma.clientVideo.findMany({ select: { id: true, videoUrl: true, posterUrl: true } }),
    prisma.sectionItem.findMany({ select: { id: true, imageUrl: true, thumbUrl: true } }),
    prisma.sectionMedia.findMany({ select: { id: true, url: true, posterUrl: true } }),
  ]);

  await migrateField(
    "categories",
    categories,
    (row) => row.imageUrl,
    (row, nextUrl) => prisma.category.update({ where: { id: row.id }, data: { imageUrl: nextUrl } }),
    manifest,
    stats,
    "imageUrl",
  );
  await migrateField(
    "categories",
    categories,
    (row) => row.heroImageUrl,
    (row, nextUrl) => prisma.category.update({ where: { id: row.id }, data: { heroImageUrl: nextUrl } }),
    manifest,
    stats,
    "heroImageUrl",
  );
  await migrateField(
    "products",
    products,
    (row) => row.thumbnail,
    (row, nextUrl) => prisma.product.update({ where: { id: row.id }, data: { thumbnail: nextUrl } }),
    manifest,
    stats,
    "thumbnail",
  );
  await migrateField(
    "product_images",
    productImages,
    (row) => row.imageUrl,
    (row, nextUrl) => prisma.productImage.update({ where: { id: row.id }, data: { imageUrl: nextUrl } }),
    manifest,
    stats,
    "imageUrl",
  );
  await migrateField(
    "product_variants",
    productVariants,
    (row) => row.thumbnail,
    (row, nextUrl) => prisma.productVariant.update({ where: { id: row.id }, data: { thumbnail: nextUrl } }),
    manifest,
    stats,
    "thumbnail",
  );
  await migrateField(
    "branch_images",
    branchImages,
    (row) => row.imageUrl,
    (row, nextUrl) => prisma.branchImage.update({ where: { id: row.id }, data: { imageUrl: nextUrl } }),
    manifest,
    stats,
    "imageUrl",
  );
  await migrateField(
    "articles",
    articles,
    (row) => row.thumbnail,
    (row, nextUrl) => prisma.article.update({ where: { id: row.id }, data: { thumbnail: nextUrl } }),
    manifest,
    stats,
    "thumbnail",
  );
  await migrateField(
    "client_banners",
    clientBanners,
    (row) => row.desktopImageUrl,
    (row, nextUrl) => prisma.clientBanner.update({ where: { id: row.id }, data: { desktopImageUrl: nextUrl } }),
    manifest,
    stats,
    "desktopImageUrl",
  );
  await migrateField(
    "client_banners",
    clientBanners,
    (row) => row.mobileImageUrl,
    (row, nextUrl) => prisma.clientBanner.update({ where: { id: row.id }, data: { mobileImageUrl: nextUrl } }),
    manifest,
    stats,
    "mobileImageUrl",
  );
  await migrateField(
    "client_videos",
    clientVideos,
    (row) => row.videoUrl,
    (row, nextUrl) => prisma.clientVideo.update({ where: { id: row.id }, data: { videoUrl: nextUrl } }),
    manifest,
    stats,
    "videoUrl",
  );
  await migrateField(
    "client_videos",
    clientVideos,
    (row) => row.posterUrl,
    (row, nextUrl) => prisma.clientVideo.update({ where: { id: row.id }, data: { posterUrl: nextUrl } }),
    manifest,
    stats,
    "posterUrl",
  );
  await migrateField(
    "section_items",
    sectionItems,
    (row) => row.imageUrl,
    (row, nextUrl) => prisma.sectionItem.update({ where: { id: row.id }, data: { imageUrl: nextUrl } }),
    manifest,
    stats,
    "imageUrl",
  );
  await migrateField(
    "section_items",
    sectionItems,
    (row) => row.thumbUrl,
    (row, nextUrl) => prisma.sectionItem.update({ where: { id: row.id }, data: { thumbUrl: nextUrl } }),
    manifest,
    stats,
    "thumbUrl",
  );
  await migrateField(
    "section_media",
    sectionMedia,
    (row) => row.url,
    (row, nextUrl) => prisma.sectionMedia.update({ where: { id: row.id }, data: { url: nextUrl } }),
    manifest,
    stats,
    "url",
  );
  await migrateField(
    "section_media",
    sectionMedia,
    (row) => row.posterUrl,
    (row, nextUrl) => prisma.sectionMedia.update({ where: { id: row.id }, data: { posterUrl: nextUrl } }),
    manifest,
    stats,
    "posterUrl",
  );

  await writeManifest(manifest);
  console.log(`Done. Updated ${stats.updated} DB media fields.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
