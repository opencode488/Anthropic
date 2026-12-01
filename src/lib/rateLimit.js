function getStore() {
  if (!globalThis.__agentAiRateLimit) {
    globalThis.__agentAiRateLimit = new Map();
  }
  return globalThis.__agentAiRateLimit;
}

/**
 * Simple sliding-window rate limiter per key.
 */
export function checkRateLimit(key, { limit = 30, windowMs = 60000 } = {}) {
  const store = getStore();
  const now = Date.now();
  const cutoff = now - windowMs;

  const timestamps = (store.get(key) || []).filter((ts) => ts > cutoff);
  if (timestamps.length >= limit) {
    const retryAfterSec = Math.ceil((timestamps[0] + windowMs - now) / 1000);
    return { allowed: false, retryAfterSec: Math.max(1, retryAfterSec) };
  }

  timestamps.push(now);
  store.set(key, timestamps);

  // Periodic cleanup for stale buckets
  if (store.size > 500) {
    for (const [k, list] of store.entries()) {
      if (list.every((ts) => ts <= cutoff)) {
        store.delete(k);
      }
    }
  }

  return { allowed: true, remaining: limit - timestamps.length };
}

export function getClientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return request.headers.get('x-real-ip') || 'local';
}

