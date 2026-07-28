import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { apiOperationGroups } from "@/contracts/api-operation-registry.js";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPOSITORY_ROOT = path.resolve(path.dirname(SCRIPT_PATH), "..");
const DEFAULT_OUTPUT_PATH = path.join(
  REPOSITORY_ROOT,
  "contracts",
  "generated",
  "api-manifest.json",
);

function stableSortValue(value) {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.keys(value)
      .sort((left, right) => left.localeCompare(right))
      .map((key) => [key, stableSortValue(value[key])]),
  );
}

function stableStringify(value) {
  return `${JSON.stringify(stableSortValue(value), null, 2)}\n`;
}

function flattenOperations(value, result = []) {
  if (!value || typeof value !== "object") return result;
  if (typeof value.operationId === "string") {
    result.push(value);
    return result;
  }
  Object.values(value).forEach((entry) => flattenOperations(entry, result));
  return result;
}

function getSchemaName(schema, operationId, location) {
  const schemaName = schema?.meta?.()?.id;
  if (!schemaName) {
    throw new TypeError(
      `Schema ${location} for ${operationId} requires Zod metadata with a stable id`,
    );
  }
  return schemaName;
}

function toManifestPath(expressPath) {
  return expressPath.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

function collectSchemas(operations) {
  const schemas = new Map();

  function addSchema(schema, operationId, location) {
    const schemaName = getSchemaName(schema, operationId, location);
    const jsonSchema = stableSortValue(z.toJSONSchema(schema));
    const existing = schemas.get(schemaName);
    if (existing && stableStringify(existing) !== stableStringify(jsonSchema)) {
      throw new TypeError(`Conflicting definitions for schema ${schemaName}`);
    }
    schemas.set(schemaName, jsonSchema);
    return schemaName;
  }

  for (const operation of operations) {
    for (const [location, schema] of Object.entries(operation.request || {})) {
      addSchema(schema, operation.operationId, `request.${location}`);
    }
    if (operation.response?.data) {
      addSchema(operation.response.data, operation.operationId, "response.data");
    }
  }

  return Object.fromEntries(
    [...schemas.entries()].sort(([left], [right]) => left.localeCompare(right)),
  );
}

function createApiManifest() {
  const operations = apiOperationGroups
    .flatMap((operationGroup) => flattenOperations(operationGroup))
    .sort((left, right) => left.operationId.localeCompare(right.operationId));
  const seenOperationIds = new Set();
  const seenRoutes = new Set();

  const manifestOperations = operations.map((operation) => {
    if (seenOperationIds.has(operation.operationId)) {
      throw new TypeError(`Duplicate operationId: ${operation.operationId}`);
    }
    seenOperationIds.add(operation.operationId);

    const publicPath = toManifestPath(operation.path);
    const routeKey = `${operation.method.toUpperCase()} ${publicPath}`;
    if (seenRoutes.has(routeKey)) {
      throw new TypeError(`Duplicate operation route: ${routeKey}`);
    }
    seenRoutes.add(routeKey);

    const request = Object.fromEntries(
      Object.entries(operation.request || {})
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([location, schema]) => [
          location,
          {
            $ref: `#/schemas/${getSchemaName(
              schema,
              operation.operationId,
              `request.${location}`,
            )}`,
          },
        ]),
    );

    return {
      operationId: operation.operationId,
      owner: operation.owner,
      audience: operation.audience,
      auth: operation.auth,
      method: operation.method.toUpperCase(),
      path: publicPath,
      ...(Object.keys(request).length ? { request } : {}),
      response: {
        status: operation.response.status,
        envelope: operation.response.envelope,
        data: {
          $ref: `#/schemas/${getSchemaName(
            operation.response.data,
            operation.operationId,
            "response.data",
          )}`,
        },
      },
      source: operation.source,
    };
  });

  const payload = {
    schemaVersion: 1,
    apiVersion: "1.0.0",
    basePath: "/api",
    operations: manifestOperations,
    schemas: collectSchemas(operations),
  };
  const sourceHash = `sha256:${createHash("sha256")
    .update(stableStringify(payload))
    .digest("hex")}`;

  return stableSortValue({
    ...payload,
    sourceHash,
  });
}

function serializeApiManifest(manifest = createApiManifest()) {
  return stableStringify(manifest);
}

async function writeApiManifest(outputPath = DEFAULT_OUTPUT_PATH) {
  const content = serializeApiManifest();
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, content, "utf8");
  return { content, outputPath };
}

async function checkApiManifest(outputPath = DEFAULT_OUTPUT_PATH) {
  const expected = serializeApiManifest();
  const actual = await readFile(outputPath, "utf8").catch(() => null);
  if (actual !== expected) {
    throw new Error(
      `API manifest is stale. Run npm run contracts:generate (${path.relative(
        REPOSITORY_ROOT,
        outputPath,
      )})`,
    );
  }
  return { content: expected, outputPath };
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const result = checkOnly
    ? await checkApiManifest()
    : await writeApiManifest();
  console.log(
    `${checkOnly ? "Verified" : "Generated"} API manifest: ${path.relative(
      REPOSITORY_ROOT,
      result.outputPath,
    )}`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

export {
  DEFAULT_OUTPUT_PATH,
  checkApiManifest,
  createApiManifest,
  serializeApiManifest,
  stableSortValue,
  writeApiManifest,
};
