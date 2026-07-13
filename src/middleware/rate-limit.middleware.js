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

function createRateLimiter({ windowMs = 60_000, max = 30, code = "RATE_LIMITED" } = {}) {
  return function rateLimiter(req, res, next) {
    const now = Date.now();
    pruneExpiredBuckets(now);
    const key = `${req.baseUrl}:${req.route?.path || req.path}:${resolveClientKey(req)}`;
    const current = buckets.get(key);
    const bucket = !current || current.resetAt <= now
      ? { count: 0, resetAt: now + windowMs }
      : current;

    bucket.count += 1;
    buckets.set(key, bucket);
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
