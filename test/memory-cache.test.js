import assert from "node:assert/strict";
import test from "node:test";

import { invalidate, invalidatePrefix, readCache, remember } from "../src/shared/cache/memory-cache.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("remember coalesces concurrent cache misses", async () => {
  const key = `test:cache:coalesce:${Date.now()}`;
  let computations = 0;
  const compute = async () => {
    computations += 1;
    await wait(5);
    return { version: computations };
  };

  const [first, second] = await Promise.all([
    remember(key, compute, 100, 100),
    remember(key, compute, 100, 100),
  ]);

  assert.deepEqual(first, { version: 1 });
  assert.deepEqual(second, { version: 1 });
  assert.equal(computations, 1);
  invalidate(key);
});

test("remember serves stale data while refreshing in the background", async () => {
  const key = `test:cache:stale:${Date.now()}`;
  let version = 0;
  const compute = async () => ({ version: ++version });

  assert.deepEqual(await remember(key, compute, 5, 100), { version: 1 });
  await wait(10);

  const stale = await remember(key, compute, 5, 100);
  assert.deepEqual(stale, { version: 1 });

  await wait(5);
  assert.deepEqual(await remember(key, compute, 50, 100), { version: 2 });
  invalidate(key);
});

test("prefix invalidation prevents an in-flight stale computation from repopulating cache", async () => {
  const prefix = `test:cache:invalidate:${Date.now()}:`;
  const key = `${prefix}users`;
  let release;
  const slowValue = remember(key, () => new Promise((resolve) => { release = resolve; }), 100);

  await wait(0);
  invalidatePrefix(prefix);
  release({ version: 1 });
  assert.deepEqual(await slowValue, { version: 1 });
  assert.equal(readCache(key), null);

  assert.deepEqual(await remember(key, async () => ({ version: 2 }), 100), { version: 2 });
  invalidate(key);
});
