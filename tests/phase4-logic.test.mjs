import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateCoupon, normaliseCouponCode, isFeatured, sortFeaturedFirst,
  isSubscriptionActive, subscriptionEndsAt, clampCommissionRate,
  defaultCommissionForCategory, planByCode,
} from "../src/lib/phase4-logic.mjs";
import { signWebhook, verifyWebhook, parseSignatureHeader } from "../src/lib/webhook.mjs";

const now = "2026-12-30T00:00:00.000Z";
const pct = { code: "EID10", kind: "percent", value: 10, max_discount_pkr: 10000,
  min_total_pkr: 20000, is_active: true };

test("coupon percent with cap and min total", () => {
  assert.deepEqual(validateCoupon(pct, { totalPkr: 80000, nowIso: now }),
    { ok: true, discountPkr: 8000, payablePkr: 72000 });
  assert.equal(validateCoupon(pct, { totalPkr: 300000, nowIso: now }).discountPkr, 10000);
  assert.equal(validateCoupon(pct, { totalPkr: 10000, nowIso: now }).ok, false);
});

test("coupon fixed, never exceeds total, never free-negative", () => {
  const fixed = { kind: "fixed", value: 5000, is_active: true };
  assert.equal(validateCoupon(fixed, { totalPkr: 80000, nowIso: now }).payablePkr, 75000);
  assert.equal(validateCoupon(fixed, { totalPkr: 3000, nowIso: now }).payablePkr, 0);
  assert.equal(validateCoupon({ kind: "percent", value: 500, is_active: true },
    { totalPkr: 10000, nowIso: now }).discountPkr, 9000); // clamped to 90%
});

test("coupon expiry, start, usage and per-user limits", () => {
  assert.equal(validateCoupon({ ...pct, ends_at: "2026-12-29T00:00:00Z" },
    { totalPkr: 80000, nowIso: now }).reason, "Coupon expired");
  assert.equal(validateCoupon({ ...pct, starts_at: "2027-01-01T00:00:00Z" },
    { totalPkr: 80000, nowIso: now }).ok, false);
  assert.equal(validateCoupon({ ...pct, max_uses: 5, uses_count: 5 },
    { totalPkr: 80000, nowIso: now }).ok, false);
  assert.equal(validateCoupon({ ...pct, per_user_limit: 1 },
    { totalPkr: 80000, nowIso: now, userUses: 1 }).ok, false);
  assert.equal(validateCoupon({ ...pct, is_active: false },
    { totalPkr: 80000, nowIso: now }).ok, false);
  assert.equal(validateCoupon(undefined, { totalPkr: 80000, nowIso: now }).ok, false);
});

test("coupon vendor/category/city scoping", () => {
  assert.equal(validateCoupon({ ...pct, city: "Hyderabad" },
    { totalPkr: 80000, city: "Sukkur", nowIso: now }).ok, false);
  assert.equal(validateCoupon({ ...pct, city: "Hyderabad" },
    { totalPkr: 80000, city: "Hyderabad", nowIso: now }).ok, true);
  assert.equal(validateCoupon({ ...pct, vendor_id: "v1" },
    { totalPkr: 80000, vendorId: "v2", nowIso: now }).ok, false);
  assert.equal(normaliseCouponCode(" eid-10 "), "EID-10");
  assert.equal(normaliseCouponCode("a b!c"), "ABC");
});

test("featured: admin window, subscription window, sorting", () => {
  assert.equal(isFeatured({ featuredUntil: "2027-01-15T00:00:00Z" }, now), true);
  assert.equal(isFeatured({ featuredUntil: "2026-12-01T00:00:00Z" }, now), false);
  assert.equal(isFeatured({ subscription: { plan_code: "featured_monthly",
    status: "active", starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" } }, now), true);
  assert.equal(isFeatured({ subscription: { plan_code: "free",
    status: "active", starts_at: "2026-12-01T00:00:00Z", ends_at: null } }, now), false);
  const vendors = [
    { slug: "plain", rating: 5, reviews: 500 },
    { slug: "feat", rating: 4, reviews: 5, featuredUntil: "2027-02-01T00:00:00Z" },
  ];
  assert.equal(sortFeaturedFirst(vendors, now)[0].slug, "feat");
  assert.equal(vendors[0].slug, "plain"); // no mutation
});

test("subscription active window + ends-at math", () => {
  const sub = { status: "active", starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" };
  assert.equal(isSubscriptionActive(sub, now), true);
  assert.equal(isSubscriptionActive({ ...sub, status: "cancelled" }, now), false);
  assert.equal(isSubscriptionActive(sub, "2027-01-01T00:00:00Z"), false);
  assert.equal(subscriptionEndsAt("featured_monthly", now), "2027-01-29T00:00:00.000Z");
  assert.equal(subscriptionEndsAt("free", now), null);
  assert.equal(planByCode("nope").code, "free");
});

test("commission clamp + category defaults", () => {
  assert.equal(clampCommissionRate(0.9), 0.5);
  assert.equal(clampCommissionRate(-1), 0);
  assert.equal(clampCommissionRate("x"), 0.1);
  assert.equal(defaultCommissionForCategory("Halls & Marquees"), 0.05);
  assert.equal(defaultCommissionForCategory("Caterers"), 0.07);
  assert.equal(defaultCommissionForCategory("Photographers"), 0.1);
});

test("webhook HMAC sign/verify roundtrip", () => {
  const body = JSON.stringify({ id: "evt_1", type: "payment.verified" });
  const header = signWebhook(body, "test-secret", 1_700_000_000);
  assert.deepEqual(parseSignatureHeader(header).t, "1700000000");
  assert.equal(verifyWebhook({ rawBody: body, signatureHeader: header,
    secret: "test-secret", nowSec: 1_700_000_100 }).ok, true);
});

test("webhook rejects tamper, wrong secret, stale, missing secret", () => {
  const body = JSON.stringify({ id: "evt_1", type: "payment.verified" });
  const header = signWebhook(body, "test-secret", 1_700_000_000);
  assert.equal(verifyWebhook({ rawBody: body.replace("evt_1", "evt_2"),
    signatureHeader: header, secret: "test-secret", nowSec: 1_700_000_100 }).ok, false);
  assert.equal(verifyWebhook({ rawBody: body, signatureHeader: header,
    secret: "wrong", nowSec: 1_700_000_100 }).ok, false);
  assert.equal(verifyWebhook({ rawBody: body, signatureHeader: header,
    secret: "test-secret", nowSec: 1_700_001_000 }).reason, "stale");
  assert.equal(verifyWebhook({ rawBody: body, signatureHeader: header,
    secret: "", nowSec: 1_700_000_100 }).reason, "not_configured");
  assert.equal(verifyWebhook({ rawBody: body, signatureHeader: "garbage",
    secret: "test-secret", nowSec: 1_700_000_100 }).ok, false);
});

import { rateLimitMemory, rateLimitUpstash, rateLimitWithFallback }
  from "../src/lib/rate-limit-core.mjs";

test("rate limiter memory window", () => {
  const t0 = 1_000_000;
  assert.equal(rateLimitMemory("t-mem", 2, 60_000, t0), true);
  assert.equal(rateLimitMemory("t-mem", 2, 60_000, t0 + 1), true);
  assert.equal(rateLimitMemory("t-mem", 2, 60_000, t0 + 2), false);
  assert.equal(rateLimitMemory("t-mem", 2, 60_000, t0 + 61_000), true);
});

test("rate limiter upstash adapter + fallback", async () => {
  const env = { UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "test" };
  const okFetch = async () => ({ ok: true, json: async () => [{ result: 3 }, { result: 1 }] });
  assert.equal(await rateLimitUpstash("k", 5, 60_000, env, okFetch), true);
  assert.equal(await rateLimitUpstash("k", 2, 60_000, env, okFetch), false);
  const downFetch = async () => { throw new Error("down"); };
  assert.equal(await rateLimitUpstash("k", 5, 60_000, env, downFetch), null);
  assert.equal(await rateLimitUpstash("k", 5, 60_000, {}, okFetch), null);
  // Redis down -> memory fallback still limits
  assert.equal(await rateLimitWithFallback("t-fallback", 1, 60_000, env, downFetch), true);
  assert.equal(await rateLimitWithFallback("t-fallback", 1, 60_000, env, downFetch), false);
});
