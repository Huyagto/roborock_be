import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { cloudinary } from "../src/config/cloudinary.js";
import PRODUCTS_JSON from "../prisma/products.json" with { type: "json" };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const seedFilePath = path.join(repoRoot, "prisma", "seed.js");
const manifestPath = path.join(repoRoot, "prisma", "seed-media.manifest.json");

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Missing DIRECT_URL or DATABASE_URL in .env");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const videoExtensions = new Set([".mp4", ".webm", ".mov", ".m4v"]);
const mediaHostPattern = /https:\/\/roborock\.com\.vn\/cdn\/shop\/[^\s"'`)}]+/gi;

function normalizeUrl(value) {
  return String(value || "").trim();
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
  const pathname = parsed?.pathname || "";
  return path.posix.extname(pathname).toLowerCase();
}

function mediaTypeFromUrl(value) {
  const ext = extensionFromUrl(value);
  if (videoExtensions.has(ext)) return "VIDEO";
  return "IMAGE";
}

function contentTypeFromUrl(value) {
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
  const pathname = parsed?.pathname || "";
  const base = path.posix.basename(pathname);
  return base || `asset${extensionFromUrl(value) || ""}`;
}

function sourceKey(value) {
  return normalizeUrl(value);
}

function publicIdForSource(value) {
  const parsed = parseUrl(value);
  const pathname = parsed?.pathname || "";
  const fileName = path.posix.basename(pathname, path.posix.extname(pathname)) || "asset";
  const slug = fileName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "asset";
  const hash = crypto.createHash("sha1").update(sourceKey(value)).digest("hex").slice(0, 12);
  return `roborock/seed-media/${slug}-${hash}`;
}

function collectUrlsFromValue(value, target = new Set()) {
  if (typeof value === "string") {
    const normalized = normalizeUrl(value);
    if (normalized.startsWith("https://roborock.com.vn/cdn/shop/")) {
      target.add(normalized);
    }
    return target;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => collectUrlsFromValue(item, target));
    return target;
  }

  if (value && typeof value === "object") {
    Object.values(value).forEach((entry) => collectUrlsFromValue(entry, target));
  }

  return target;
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
  const publicId = publicIdForSource(sourceUrl);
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
      mimeType: contentTypeFromUrl(sourceUrl),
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
    mimeType: contentTypeFromUrl(sourceUrl),
  };
}

async function upsertMediaAssetRecord(sourceUrl, uploaded) {
  await prisma.mediaAsset.upsert({
    where: { publicPath: sourceUrl },
    update: {
      fileName: fileNameFromUrl(sourceUrl),
      mediaType: uploaded.mediaType,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.bytes,
      width: uploaded.width,
      height: uploaded.height,
      cloudinaryUrl: uploaded.cloudinaryUrl,
      publicId: uploaded.publicId,
      sourceRefs: [{ source: "prisma/seed.js", originalUrl: sourceUrl }],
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
      sourceRefs: [{ source: "prisma/seed.js", originalUrl: sourceUrl }],
    },
  });
}

async function main() {
  const seedContent = await fs.readFile(seedFilePath, "utf8");
  const seedUrls = new Set(seedContent.match(mediaHostPattern) || []);
  const productUrls = collectUrlsFromValue(PRODUCTS_JSON);
  const allUrls = Array.from(new Set([...seedUrls, ...productUrls])).sort((a, b) => a.localeCompare(b));
  const manifest = await readManifest();

  console.log(`Found ${allUrls.length} remote seed media URLs.`);

  for (const sourceUrl of allUrls) {
    const existing = manifest[sourceUrl];
    if (existing?.cloudinaryUrl) {
      await upsertMediaAssetRecord(sourceUrl, {
        cloudinaryUrl: existing.cloudinaryUrl,
        publicId: existing.publicId || null,
        width: existing.width || null,
        height: existing.height || null,
        bytes: existing.bytes || null,
        mediaType: existing.mediaType || mediaTypeFromUrl(sourceUrl),
        mimeType: existing.mimeType || contentTypeFromUrl(sourceUrl),
      });
      console.log(`skip ${sourceUrl}`);
      continue;
    }

    const uploaded = await uploadRemoteAsset(sourceUrl);
    manifest[sourceUrl] = {
      cloudinaryUrl: uploaded.cloudinaryUrl,
      publicId: uploaded.publicId,
      mediaType: uploaded.mediaType,
      mimeType: uploaded.mimeType,
      width: uploaded.width,
      height: uploaded.height,
      bytes: uploaded.bytes,
      uploadedAt: new Date().toISOString(),
    };

    await upsertMediaAssetRecord(sourceUrl, uploaded);
    await writeManifest(manifest);
    console.log(`uploaded ${sourceUrl} -> ${uploaded.cloudinaryUrl}`);
  }

  await writeManifest(manifest);
  console.log(`Done. Manifest saved to ${manifestPath}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
