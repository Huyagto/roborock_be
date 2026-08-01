const DEFAULT_TTL_MS = 60_000;
const DEFAULT_STALE_TTL_MS = 0;
const MAX_CACHE_ENTRIES = 500;

const cacheStore = new Map();
const pendingComputations = new Map();

function now() {
  return Date.now();
}

function isExpired(entry) {
  return !entry || entry.expiresAt <= now();
}

function isDead(entry) {
  return !entry || entry.staleUntil <= now();
}

function readCache(key) {
  const entry = cacheStore.get(key);
  if (isDead(entry)) {
    cacheStore.delete(key);
    return null;
  }
  return isExpired(entry) ? null : entry.value;
}

function writeCache(key, value, ttlMs = DEFAULT_TTL_MS, staleTtlMs = DEFAULT_STALE_TTL_MS) {
  // Remove expired entries opportunistically and cap the cache. Map preserves
  // insertion order, so the first key is the oldest remaining entry.
  for (const [cachedKey, entry] of cacheStore) {
    if (isDead(entry)) cacheStore.delete(cachedKey);
  }
  while (cacheStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey === undefined) break;
    cacheStore.delete(oldestKey);
  }

  cacheStore.set(key, {
    value,
    expiresAt: now() + ttlMs,
    staleUntil: now() + ttlMs + staleTtlMs,
  });
  return value;
}

function startComputation(key, compute, ttlMs, staleTtlMs) {
  const pending = pendingComputations.get(key);
  if (pending) return pending;

  const promise = Promise.resolve()
    .then(compute)
    .then((value) => writeCache(key, value, ttlMs, staleTtlMs))
    .finally(() => {
      pendingComputations.delete(key);
    });

  pendingComputations.set(key, promise);
  return promise;
}

async function remember(key, compute, ttlMs = DEFAULT_TTL_MS, staleTtlMs = DEFAULT_STALE_TTL_MS) {
  const entry = cacheStore.get(key);
  if (entry && !isExpired(entry)) return entry.value;

  if (entry && !isDead(entry)) {
    // Serve the last known-good public response immediately and refresh it in
    // the background. A failed refresh leaves the stale value available until
    // its bounded stale window closes.
    void startComputation(key, compute, ttlMs, staleTtlMs).catch(() => undefined);
    return entry.value;
  }

  if (entry) cacheStore.delete(key);
  return startComputation(key, compute, ttlMs, staleTtlMs);
}

function invalidate(key) {
  cacheStore.delete(key);
  pendingComputations.delete(key);
}

export {
  invalidate,
  readCache,
  remember,
  writeCache,
};
