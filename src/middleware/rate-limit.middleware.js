const buckets = new Map();
let requestCounter = 0;

function pruneExpiredBuckets(now) {
  requestCounter += 1;
  if (requestCounter % 500 !== 0) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function resolveClientKey(req) {
  return String(req.ip || req.socket?.remoteAddress || "unknown");
}

async function incrementDistributedBucket(key, windowMs) {
  const redisKey = `roborock:rate-limit:${createHash("sha256").update(key).digest("hex")}`;
  return executeRedis((redis) => redis.eval(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; return {n,redis.call('PTTL',KEYS[1])}",
    { keys: [redisKey], arguments: [String(windowMs)] },
  ));
}

function createRateLimiter({ windowMs = 60_000, max = 30, code = "RATE_LIMITED" } = {}) {
  return async function rateLimiter(req, res, next) {
    const now = Date.now();
    pruneExpiredBuckets(now);
    const key = `${req.baseUrl}:${req.route?.path || req.path}:${resolveClientKey(req)}`;
    const distributed = await incrementDistributedBucket(key, windowMs);
    let bucket;
    if (distributed.ok && Array.isArray(distributed.value)) {
      const [count, ttl] = distributed.value.map(Number);
      bucket = { count, resetAt: now + Math.max(1, ttl) };
    } else {
      const current = buckets.get(key);
      bucket = !current || current.resetAt <= now
        ? { count: 0, resetAt: now + windowMs }
        : current;
      bucket.count += 1;
      buckets.set(key, bucket);
    }
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - bucket.count)));
    res.setHeader("RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > max) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      return res.status(429).json({
        success: false,
        code,
        message: "Quá nhiều yêu cầu. Vui lòng thử lại sau.",
      });
    }
    return next();
  };
}

export default createRateLimiter;
import { createHash } from "node:crypto";
import { executeRedis } from "@/shared/redis/redis-store.js";
