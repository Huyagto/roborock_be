import "dotenv/config";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const productsJsonPath = path.resolve(__dirname, "../prisma/products.json");
const SITE_ORIGIN = "https://roborock.com.vn";
const REQUEST_DELAY_MS = 350;
const MAX_RETRIES = 4;

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("Missing DIRECT_URL or DATABASE_URL in .env");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)));
}

function stripTags(value) {
  return decodeHtmlEntities(
    String(value || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<\/li>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function extractListItems(html) {
  const matches = [...String(html || "").matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
  if (matches.length) {
    return matches
      .map((match) => stripTags(match[1]))
      .filter(Boolean);
  }

  return stripTags(html)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function extractAccordionSections(html) {
  const sections = [];
  const sectionPattern =
    /<details class="details"[\s\S]*?<summary[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>[\s\S]*?<\/summary>[\s\S]*?<div class="details__content text-base rte">([\s\S]*?)<\/div>[\s\S]*?<\/details>/gi;

  for (const match of html.matchAll(sectionPattern)) {
    const title = stripTags(match[1]);
    const items = extractListItems(match[2]);

    if (!title || !items.length) continue;

    sections.push({
      title,
      normalizedTitle: normalizeText(title),
      items,
    });
  }

  return sections;
}

function extractFaqItems(html) {
  const normalizedHtml = normalizeText(html);
  const faqIndex = normalizedHtml.indexOf("nhung cau hoi thuong gap");
  if (faqIndex < 0) return [];

  const faqHtml = html.slice(faqIndex);
  const faqPattern =
    /<details class="details"[\s\S]*?<summary[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>[\s\S]*?<\/summary>[\s\S]*?<div class="details__content text-base rte">([\s\S]*?)<\/div>[\s\S]*?<\/details>/gi;

  const items = [];
  for (const match of faqHtml.matchAll(faqPattern)) {
    const question = stripTags(match[1]).replace(/\*+/g, "").trim();
    const answer = stripTags(match[2]);
    if (!question || !answer) continue;
    items.push({ question, answer });
  }

  return items;
}

function pickSectionItems(sections, keywords) {
  const section = sections.find((item) =>
    keywords.some((keyword) => item.normalizedTitle.includes(keyword)),
  );

  return section?.items || [];
}

function parseSpecificationLines(lines) {
  return lines
    .map((line) => {
      const [label, ...detailParts] = String(line || "").split(":");
      const detail = detailParts.join(":").trim();
      return label?.trim() ? { label: label.trim(), detail } : null;
    })
    .filter(Boolean);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hasImportedDetail(product) {
  return (
    Array.isArray(product?.features) &&
    product.features.length > 0 &&
    Array.isArray(product?.specifications) &&
    product.specifications.length > 0
  );
}

async function fetchProductDetail(slug, attempt = 0) {
  const url = `${SITE_ORIGIN}/products/${encodeURIComponent(slug)}`;
  const response = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 (compatible; RoborockImporter/1.0)",
      accept: "text/html,application/xhtml+xml",
    },
  });

  if (response.status === 429 && attempt < MAX_RETRIES) {
    const waitTime = REQUEST_DELAY_MS * (attempt + 2) * 4;
    console.warn(`Rate limited for ${slug}. Retrying in ${waitTime}ms...`);
    await sleep(waitTime);
    return fetchProductDetail(slug, attempt + 1);
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status}`);
  }

  const html = await response.text();
  const sections = extractAccordionSections(html);
  const features = pickSectionItems(sections, ["dac diem noi bat", "tinh nang noi bat"]);
  const specifications = parseSpecificationLines(
    pickSectionItems(sections, ["thong so ky thuat"]),
  );
  const packageItems = pickSectionItems(sections, ["tron bo san pham"]);
  const faqItems = extractFaqItems(html);

  return {
    siteUrl: url,
    features,
    specifications,
    packageItems,
    faqItems,
  };
}

async function main() {
  const source = await readFile(productsJsonPath, "utf8");
  const products = JSON.parse(source);
  const updatedProducts = [];

  for (const product of products) {
    if (!product?.slug) {
      updatedProducts.push(product);
      continue;
    }

    if (hasImportedDetail(product)) {
      updatedProducts.push(product);
      continue;
    }

    try {
      console.log(`Importing details for ${product.slug}...`);
      const detail = await fetchProductDetail(product.slug);

      updatedProducts.push({
        ...product,
        siteUrl: detail.siteUrl,
        features: detail.features,
        specifications: detail.specifications,
        packageItems: detail.packageItems,
        faqItems: detail.faqItems,
      });

      await prisma.product.updateMany({
        where: { slug: product.slug },
        data: {
          features: detail.features,
          specifications: detail.specifications,
        },
      });
      await sleep(REQUEST_DELAY_MS);
    } catch (error) {
      console.warn(`Skipping ${product.slug}: ${error.message}`);
      updatedProducts.push(product);
    }
  }

  await writeFile(productsJsonPath, `${JSON.stringify(updatedProducts, null, 2)}\n`, "utf8");
  console.log("Imported product details from roborock.com.vn successfully.");
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
