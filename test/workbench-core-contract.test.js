import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import {
  workbenchCoreOperations,
} from "../src/modules/workbench-core/contract/workbench-core.contract.js";
import workbenchCoreRouter from "../src/modules/workbench-core/routes/workbench-core.route.js";

const directory = path.dirname(fileURLToPath(import.meta.url));

async function listSourceFiles(root) {
  const entries = await readdir(root, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const entryPath = path.join(root, entry.name);
    return entry.isDirectory()
      ? listSourceFiles(entryPath)
      : [entryPath];
  }));
  return nested.flat();
}

function operations() {
  return [
    workbenchCoreOperations.overview.get,
    workbenchCoreOperations.branches.list,
    workbenchCoreOperations.notifications.list,
    workbenchCoreOperations.notifications.markAllRead,
    workbenchCoreOperations.notifications.markRead,
  ];
}

test("workbench-core contract owns all five remaining routes", () => {
  const list = operations();
  assert.equal(list.length, 5);
  assert.equal(
    new Set(list.map(({ operationId }) => operationId)).size,
    5,
  );
  assert.deepEqual(
    list.map(({ method, path: routePath }) =>
      `${method.toUpperCase()} ${routePath}`),
    [
      "GET /workbench/overview",
      "GET /workbench/branches",
      "GET /workbench/notifications",
      "PATCH /workbench/notifications/read-all",
      "PATCH /workbench/notifications/:id/read",
    ],
  );
});

test("workbench-core router preserves auth and route order", () => {
  assert.equal(workbenchCoreRouter.stack.length, 6);
  assert.equal(workbenchCoreRouter.stack[0].route, undefined);
  assert.equal(
    workbenchCoreRouter.stack[0].handle.name,
    "authMiddleware",
  );

  const actual = workbenchCoreRouter.stack
    .slice(1)
    .map((layer) =>
      `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`);
  const expected = operations().map(
    ({ method, path: routePath }) =>
      `${method.toUpperCase()} ${routePath}`,
  );
  assert.deepEqual(actual, expected);
});

test("workbench-core schemas remain manifest compatible", () => {
  for (const operation of operations()) {
    assert.ok(operation.response.data.meta()?.id);
    assert.doesNotThrow(() =>
      z.toJSONSchema(operation.response.data));
    for (const schema of Object.values(
      operation.request || {},
    )) {
      assert.ok(schema.meta()?.id);
      assert.doesNotThrow(() => z.toJSONSchema(schema));
    }
  }
});

test("workbench-core production code avoids the workbench god barrels", async () => {
  const files = [
    "src/modules/workbench-core/controller/workbench-core.controller.js",
    "src/modules/workbench-core/service/workbench-core.service.js",
    "src/modules/workbench-core/repository/workbench-core.repository.js",
  ];

  for (const relativePath of files) {
    const source = await readFile(
      path.join(directory, "..", relativePath),
      "utf8",
    );
    assert.doesNotMatch(
      source,
      /modules\/workbench\//,
      relativePath,
    );
  }
});

test("backend modules no longer depend on the legacy workbench module", async () => {
  const modulesRoot = path.join(directory, "../src/modules");
  const sourceFiles = (await listSourceFiles(modulesRoot))
    .filter((filePath) => /\.(?:js|mjs)$/.test(filePath));

  for (const filePath of sourceFiles) {
    const source = await readFile(filePath, "utf8");
    assert.doesNotMatch(
      source,
      /@\/modules\/workbench\//,
      path.relative(modulesRoot, filePath),
    );
  }

  assert.deepEqual(
    sourceFiles
      .map((filePath) => path.relative(modulesRoot, filePath))
      .filter((filePath) => filePath.startsWith(`workbench${path.sep}`)),
    [],
  );
});
