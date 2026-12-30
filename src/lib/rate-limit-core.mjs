/**
 * Rate-limit core (pure-ish, unit-tested). Upstash Redis REST adapter with
 * bounded in-memory fallback. Keys must never contain PII.
 */
const buckets = new Map();
const MAX_KEYS = 10_000;

export function rateLimitMemory(key, limit = 10, windowMs = 60_000, now = Date.now()) {
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    if (buckets.size >= MAX_KEYS) {
      for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
      if (buckets.size >= MAX_KEYS) return false;
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs }); return true;
  }
  if (b.count >= limit) return false;
  b.count++; return true;
}

export async function rateLimitUpstash(key, limit, windowMs, env, fetchFn = fetch) {
  const url = env?.UPSTASH_REDIS_REST_URL;
  const token = env?.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const redisKey = `rl:${key}`;
    const res = await fetchFn(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["PEXPIRE", redisKey, String(windowMs), "NX"],
      ]),
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const count = Number(data?.[0]?.result);
    if (!Number.isFinite(count)) return null;
    return count <= limit;
  } catch { return null; }
}

export async function rateLimitWithFallback(key, limit, windowMs, env, fetchFn = fetch) {
  const redis = await rateLimitUpstash(key, limit, windowMs, env, fetchFn);
  if (redis !== null) return redis;
  return rateLimitMemory(key, limit, windowMs);
}
