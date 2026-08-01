import { createClient } from "redis";

let client = null;
let initialization = null;
let lastErrorLogAt = 0;

function logError(error) {
  const now = Date.now();
  if (now - lastErrorLogAt < 30_000) return;
  lastErrorLogAt = now;
  console.warn("Redis data store unavailable; using persistent/local fallback:", error?.message || error);
}

async function connect(url) {
  const nextClient = createClient({ url });
  nextClient.on("error", logError);
  await nextClient.connect();
  client = nextClient;
  console.log("Redis data store connected");
  return client;
}

function initializeRedisStore({ url = process.env.REDIS_URL || "" } = {}) {
  if (!url) return Promise.resolve(null);
  if (!initialization) {
    initialization = connect(url).catch((error) => {
      logError(error);
      initialization = null;
      return null;
    });
  }
  return initialization;
}

function getRedisStoreClient() {
  return client?.isReady ? client : null;
}

async function executeRedis(operation) {
  const readyClient = getRedisStoreClient();
  if (!readyClient) return { ok: false, value: null };
  try {
    return { ok: true, value: await operation(readyClient) };
  } catch (error) {
    logError(error);
    return { ok: false, value: null };
  }
}

async function closeRedisStore() {
  const current = client;
  client = null;
  initialization = null;
  if (current?.isOpen) await current.close();
}

export { closeRedisStore, executeRedis, getRedisStoreClient, initializeRedisStore };
