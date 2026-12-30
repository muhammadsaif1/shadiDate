/**
 * Fixed-window rate limiter (Phase 4): Upstash Redis REST when
 * UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set (shared across
 * instances), bounded in-memory fallback otherwise / on Redis failure
 * (fail-open to memory, never lock users out, still caps per-instance abuse).
 * Core logic lives in rate-limit-core.mjs so unit tests import the real code.
 */
import {
  rateLimitMemory as memoryImpl,
  rateLimitUpstash as upstashImpl,
  rateLimitWithFallback,
} from "./rate-limit-core.mjs";

export function rateLimitMemory(key: string, limit = 10, windowMs = 60_000,
  now = Date.now()): boolean {
  return memoryImpl(key, limit, windowMs, now) as boolean;
}
/** Sync legacy helper (memory only). Prefer rateLimitAsync in API routes. */
export function rateLimit(key: string, limit = 10, windowMs = 60_000): boolean {
  return rateLimitMemory(key, limit, windowMs);
}
export function upstashConfigured(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL
    && process.env.UPSTASH_REDIS_REST_TOKEN);
}
export async function rateLimitUpstash(key: string, limit: number, windowMs: number,
  fetchFn: typeof fetch = fetch): Promise<boolean | null> {
  return upstashImpl(key, limit, windowMs, process.env, fetchFn) as Promise<boolean | null>;
}
export async function rateLimitAsync(key: string, limit = 10, windowMs = 60_000): Promise<boolean> {
  return rateLimitWithFallback(key, limit, windowMs, process.env) as Promise<boolean>;
}
