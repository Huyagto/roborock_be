import { randomUUID } from "node:crypto";
import { createClient } from "redis";
import { executeRedis } from "@/shared/redis/redis-store.js";

const clients = new Map();
const instanceId = randomUUID();
const PRESENCE_KEY = "roborock:presence:connections";
const PRESENCE_TTL_MS = 3 * 60 * 60 * 1000;

let redisPublisher = null;
let redisSubscriber = null;
let redisChannel = "roborock:realtime:v1";
let redisInitialization = null;
let lastRedisErrorLogAt = 0;

function getConnectionCount() {
  let total = 0;
  for (const userClients of clients.values()) total += userClients.size;
  return total;
}

function assertRealtimeCapacity(user, { perUser = 3, total = 1000 } = {}) {
  const userCount = clients.get(Number(user.id))?.size || 0;
  if (userCount >= perUser || getConnectionCount() >= total) {
    throw { status: 429, code: "SSE_CONNECTION_LIMIT", message: "Too many realtime connections" };
  }
}

function eventPayload(type, data = {}, actor = null, scope = {}) {
  return {
    eventId: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type,
    occurredAt: new Date().toISOString(),
    actor,
    scope,
    data,
  };
}

function writeEvent(res, event) {
  if (res.destroyed || res.writableEnded) return false;
  res.write(`event: ${event.type}\n`);
  res.write(`data: ${JSON.stringify(event)}\n\n`);
  return true;
}

function registerRealtimeClient(user, res) {
  const userId = Number(user.id);
  const presenceMember = `${userId}:${instanceId}:${randomUUID()}`;
  const client = { userId, role: user.role, res, presenceMember };
  const userClients = clients.get(userId) || new Set();
  userClients.add(client);
  clients.set(userId, userClients);

  writeEvent(res, eventPayload("connection.ready", { userId }, { userId, roleCode: user.role }));
  void executeRedis((redis) => redis.zAdd(PRESENCE_KEY, [{ score: Date.now() + PRESENCE_TTL_MS, value: presenceMember }]));

  return () => {
    userClients.delete(client);
    if (!userClients.size) clients.delete(userId);
    void executeRedis((redis) => redis.zRem(PRESENCE_KEY, presenceMember));
  };
}

async function getOnlineUserIds() {
  const onlineIds = new Set([...clients.keys()].map(Number));
  const result = await executeRedis(async (redis) => {
    await redis.zRemRangeByScore(PRESENCE_KEY, 0, Date.now());
    return redis.zRangeByScore(PRESENCE_KEY, Date.now(), "+inf");
  });
  if (result.ok) {
    for (const member of result.value || []) {
      const userId = Number(String(member).split(":", 1)[0]);
      if (Number.isFinite(userId)) onlineIds.add(userId);
    }
  }
  return onlineIds;
}

function deliverLocally(event, target = { kind: "all" }) {
  if (!event?.type || !["all", "user", "role"].includes(target?.kind)) return;

  if (target.kind === "user") {
    const userClients = clients.get(Number(target.value));
    if (userClients) {
      for (const client of userClients) writeEvent(client.res, event);
    }
    return;
  }

  for (const userClients of clients.values()) {
    for (const client of userClients) {
      if (target.kind !== "role" || client.role === target.value) writeEvent(client.res, event);
    }
  }
}

function logRedisError(error) {
  const now = Date.now();
  if (now - lastRedisErrorLogAt < 30_000) return;
  lastRedisErrorLogAt = now;
  console.warn("Redis realtime transport unavailable; using local SSE fallback:", error?.message || error);
}

function publishThroughRedis(event, target) {
  if (!redisPublisher?.isReady) return;
  const envelope = JSON.stringify({ origin: instanceId, event, target });
  void redisPublisher.publish(redisChannel, envelope).catch(logRedisError);
}

function publish(event, target) {
  deliverLocally(event, target);
  publishThroughRedis(event, target);
  return event;
}

function publishToUser(userId, type, data = {}, actor = null, scope = {}) {
  return publish(eventPayload(type, data, actor, scope), { kind: "user", value: Number(userId) });
}

function publishToRole(role, type, data = {}, actor = null, scope = {}) {
  return publish(eventPayload(type, data, actor, { ...scope, roleCodes: [role] }), { kind: "role", value: role });
}

function publishToAll(type, data = {}, actor = null, scope = {}) {
  return publish(eventPayload(type, data, actor, scope), { kind: "all" });
}

function handleRedisMessage(message) {
  try {
    const envelope = JSON.parse(message);
    if (envelope?.origin === instanceId || !envelope?.event || !envelope?.target) return;
    deliverLocally(envelope.event, envelope.target);
  } catch (error) {
    logRedisError(error);
  }
}

async function connectRedis({ url, channel }) {
  if (!url) return false;
  redisChannel = channel || redisChannel;

  const publisher = createClient({ url });
  publisher.on("error", logRedisError);
  let subscriber = null;
  try {
    await publisher.connect();
    subscriber = publisher.duplicate();
    subscriber.on("error", logRedisError);
    await subscriber.connect();
    await subscriber.subscribe(redisChannel, handleRedisMessage);

    redisPublisher = publisher;
    redisSubscriber = subscriber;
    console.log(`Redis realtime transport connected on channel ${redisChannel}`);
    return true;
  } catch (error) {
    await Promise.allSettled([
      subscriber?.isOpen ? subscriber.close() : Promise.resolve(),
      publisher.isOpen ? publisher.close() : Promise.resolve(),
    ]);
    throw error;
  }
}

function initializeRealtimeBus({ url = process.env.REDIS_URL || "", channel = process.env.REDIS_REALTIME_CHANNEL || redisChannel } = {}) {
  if (!url) return Promise.resolve(false);
  if (!redisInitialization) {
    redisInitialization = connectRedis({ url, channel }).catch((error) => {
      logRedisError(error);
      redisInitialization = null;
      return false;
    });
  }
  return redisInitialization;
}

async function closeRealtimeBus() {
  const subscriber = redisSubscriber;
  const publisher = redisPublisher;
  redisSubscriber = null;
  redisPublisher = null;
  redisInitialization = null;
  await Promise.allSettled([
    subscriber?.isOpen ? subscriber.close() : Promise.resolve(),
    publisher?.isOpen ? publisher.close() : Promise.resolve(),
  ]);
}

function getRealtimeBusStatus() {
  return {
    instanceId,
    localConnections: getConnectionCount(),
    redisConfigured: Boolean(redisInitialization || process.env.REDIS_URL),
    redisReady: Boolean(redisPublisher?.isReady && redisSubscriber?.isReady),
    channel: redisChannel,
  };
}

export {
  assertRealtimeCapacity,
  closeRealtimeBus,
  eventPayload,
  getConnectionCount,
  getOnlineUserIds,
  getRealtimeBusStatus,
  initializeRealtimeBus,
  publishToAll,
  publishToRole,
  publishToUser,
  registerRealtimeClient,
};
