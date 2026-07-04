import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const filesToNormalize = [
  path.join(repoRoot, "prisma", "seed.js"),
  path.join(repoRoot, "prisma", "products.json"),
];

const manifestPaths = [
  path.join(repoRoot, "prisma", "db-media.manifest.json"),
  path.join(repoRoot, "prisma", "seed-media.manifest.json"),
];

async function readJson(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return {};
  }
}

async function buildReplacementMap() {
  const manifests = await Promise.all(manifestPaths.map(readJson));
  const replacements = new Map();

  for (const manifest of manifests) {
    for (const [sourceUrl, item] of Object.entries(manifest)) {
      if (item?.cloudinaryUrl) {
        replacements.set(sourceUrl, item.cloudinaryUrl);
      }
    }
  }

  return replacements;
}

async function normalizeFile(filePath, replacements) {
  let content = await fs.readFile(filePath, "utf8");
  let changes = 0;

  for (const [sourceUrl, cloudinaryUrl] of replacements.entries()) {
    if (!content.includes(sourceUrl)) continue;
    content = content.split(sourceUrl).join(cloudinaryUrl);
    changes += 1;
  }

  if (changes > 0) {
    await fs.writeFile(filePath, content, "utf8");
  }

  return changes;
}

async function main() {
  const replacements = await buildReplacementMap();
  let totalChanges = 0;

  for (const filePath of filesToNormalize) {
    const changes = await normalizeFile(filePath, replacements);
    totalChanges += changes;
    console.log(`${path.relative(repoRoot, filePath)}: ${changes} replacement groups`);
  }

  console.log(`Done. Total replacement groups: ${totalChanges}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
