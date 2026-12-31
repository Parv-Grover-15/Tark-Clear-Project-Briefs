/**
 * In-memory per-user (IP) sliding-window rate limiter
 * to prevent any single user from exhausting AI API credits.
 */

const DEFAULT_MAX_ENTRIES = 10_000;

/**
 * Extracts client IP. Only trusts X-Forwarded-For / X-Real-IP when
 * `trustProxy` is explicitly enabled (prevents header-spoofing bypasses).
 */
export function getClientIp(req, { trustProxy = false } = {}) {
  if (trustProxy) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.trim()) {
      return forwarded.split(",")[0].trim();
    }
    const realIp = req.headers["x-real-ip"];
    if (typeof realIp === "string" && realIp.trim()) {
      return realIp.trim();
    }
  }
  return req.socket?.remoteAddress || "unknown";
}

export function createRateLimiter({ windowMs, maxRequests, maxEntries = DEFAULT_MAX_ENTRIES }) {
  const hits = new Map();

  // Prune expired buckets periodically without keeping the event loop alive
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) hits.delete(key);
    }
  }, Math.min(windowMs, 60_000));
  if (typeof timer.unref === "function") timer.unref();

  return function checkLimit(clientKey) {
    const now = Date.now();
    let entry = hits.get(clientKey);

    if (!entry || now >= entry.resetAt) {
      if (!entry && hits.size >= maxEntries) {
        // Evict oldest entry to cap memory usage
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) hits.delete(oldestKey);
      }
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(clientKey, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, maxRequests - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    return {
      allowed: entry.count <= maxRequests,
      limit: maxRequests,
      remaining,
      resetAt: entry.resetAt,
      retryAfterSeconds: resetSeconds,
    };
  };
}
