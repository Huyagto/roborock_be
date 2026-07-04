const DEFAULT_TTL_MS = 60_000;

const cacheStore = new Map();
const pendingComputations = new Map();

function now() {
  return Date.now();
}

function isExpired(entry) {
  return !entry || entry.expiresAt <= now();
}

function readCache(key) {
  const entry = cacheStore.get(key);
  if (isExpired(entry)) {
    cacheStore.delete(key);
    return null;
  }

  return entry.value;
}

function writeCache(key, value, ttlMs = DEFAULT_TTL_MS) {
  cacheStore.set(key, {
    value,
    expiresAt: now() + ttlMs,
  });
  return value;
}

async function remember(key, compute, ttlMs = DEFAULT_TTL_MS) {
  const cachedValue = readCache(key);
  if (cachedValue !== null) {
    return cachedValue;
  }

  const pending = pendingComputations.get(key);
  if (pending) {
    return pending;
  }

  const promise = Promise.resolve()
    .then(compute)
    .then((value) => writeCache(key, value, ttlMs))
    .finally(() => {
      pendingComputations.delete(key);
    });

  pendingComputations.set(key, promise);
  return promise;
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
