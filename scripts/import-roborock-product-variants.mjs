import fs from "node:fs/promises";
import path from "node:path";

const PRODUCTS_JSON_PATH = path.resolve("prisma/products.json");
const BASE_URL = "https://roborock.com.vn";

function normalizeText(value) {
  return String(value || "").trim();
}

function normalizeColorHex(value) {
  const color = normalizeText(value).replace(/;$/, "");
  if (!color) return null;
  if (color.length > 20) return null;
  return color;
}

function slugifyVariantPart(value) {
  return normalizeText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function moneyToNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(number / 100);
}

function absoluteUrl(value) {
  if (!value) return null;
  if (value.startsWith("//")) return `https:${value}`;
  if (value.startsWith("http://") || value.startsWith("https://")) return value;
  if (value.startsWith("/")) return `${BASE_URL}${value}`;
  return value;
}

function extractColorSwatches(html) {
  const swatchMap = new Map();
  const regex =
    /<label[^>]*class="color-swatch[^"]*"[^>]*title="([^"]+)"[^>]*style="[^"]*--swatch-background:\s*([^;"']+)[^"]*"[^>]*>/g;

  for (const match of html.matchAll(regex)) {
    const label = normalizeText(match[1]);
    const colorHex = normalizeColorHex(match[2]);
    const colorName = label.split(" - ").at(-1) || label;

    if (!colorName || !colorHex) continue;
    if (!swatchMap.has(colorName)) {
      swatchMap.set(colorName, colorHex);
    }
  }

  return swatchMap;
}

function buildVariantSku(productSlug, variant, index) {
  const explicitSku = normalizeText(variant.sku);
  if (explicitSku) {
    return `${productSlug}-${slugifyVariantPart(explicitSku) || `variant-${index + 1}`}`.slice(0, 80);
  }

  const barcode = normalizeText(variant.barcode);
  if (barcode) {
    return `${productSlug}-${slugifyVariantPart(barcode) || `variant-${index + 1}`}`.slice(0, 80);
  }

  const titlePart = slugifyVariantPart(
    variant.public_title || variant.title || `variant-${index + 1}`,
  );
  return `${productSlug}-${titlePart || `variant-${index + 1}`}`.slice(0, 80);
}

function normalizeVariantRecord(product, variant, index) {
  const normalizedColorName =
    normalizeText(variant.colorName) && normalizeText(variant.colorName) !== "Default Title"
      ? normalizeText(variant.colorName)
      : null;

  return {
    ...variant,
    name: normalizedColorName ? `${product.title} - ${normalizedColorName}` : product.title,
    sku:
      `${product.slug}-${slugifyVariantPart(normalizedColorName || variant.sku || variant.name || `variant-${index + 1}`) || `variant-${index + 1}`}`.slice(
        0,
        80,
      ),
    colorName: normalizedColorName || "Default Title",
    colorHex: normalizeColorHex(variant.colorHex) || null,
    sortOrder: Number.isFinite(Number(variant.sortOrder)) ? Number(variant.sortOrder) : index,
    status: variant.status || "ACTIVE",
  };
}

function mapVariants(product, productJson, swatchMap) {
  const variants = Array.isArray(productJson?.variants) ? productJson.variants : [];

  return variants.map((variant, index) => {
    const colorName =
      normalizeText(variant.public_title) ||
      normalizeText(variant.option1) ||
      (normalizeText(variant.title) === "Default Title" ? null : normalizeText(variant.title));

    const colorHex = colorName ? swatchMap.get(colorName) || null : null;
    const featuredImage =
      absoluteUrl(variant?.featured_image?.src) ||
      absoluteUrl(variant?.featured_media?.preview_image?.src) ||
      product.thumbnail ||
      product.images?.[0] ||
      null;

    return normalizeVariantRecord(product, {
      name:
        normalizeText(variant.name) ||
        (colorName ? `${product.title} - ${colorName}` : product.title),
      sku: buildVariantSku(product.slug, variant, index),
      colorName: colorName || null,
      colorHex,
      thumbnail: featuredImage,
      priceOnline: moneyToNumber(variant.price),
      pricePos: moneyToNumber(variant.price),
      sortOrder: index,
      status: variant.available === false ? "INACTIVE" : "ACTIVE",
    }, index);
  });
}

async function fetchProductVariantData(product) {
  const productUrl = normalizeText(product.siteUrl);
  if (!productUrl.includes("/products/")) {
    return null;
  }

  const productJsonUrl = `${productUrl}.js`;
  const [htmlResponse, jsonResponse] = await Promise.all([
    fetch(productUrl),
    fetch(productJsonUrl),
  ]);

  if (!htmlResponse.ok || !jsonResponse.ok) {
    throw new Error(`Failed to fetch ${productUrl}`);
  }

  const [html, productJson] = await Promise.all([
    htmlResponse.text(),
    jsonResponse.json(),
  ]);

  const swatchMap = extractColorSwatches(html);
  return mapVariants(product, productJson, swatchMap);
}

async function main() {
  const content = await fs.readFile(PRODUCTS_JSON_PATH, "utf8");
  const products = JSON.parse(content);
  let updatedCount = 0;

  for (const product of products) {
    if (Array.isArray(product.variants) && product.variants.length) {
      product.variants = product.variants.map((variant, index) => normalizeVariantRecord(product, variant, index));
    }

    try {
      const variants = await fetchProductVariantData(product);
      if (!variants?.length) continue;

      product.variants = variants;
      updatedCount += 1;
      console.log(`Updated variants for ${product.slug}: ${variants.length}`);
    } catch (error) {
      console.warn(`Skip variants for ${product.slug}: ${error.message}`);
    }
  }

  await fs.writeFile(PRODUCTS_JSON_PATH, `${JSON.stringify(products, null, 2)}\n`, "utf8");
  console.log(`Imported variants for ${updatedCount} products`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
