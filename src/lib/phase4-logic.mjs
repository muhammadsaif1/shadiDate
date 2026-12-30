/**
 * Phase 4 pure business logic (unit-tested, shared client/server):
 * coupons / platform deals, vendor plans, featured sorting, commission.
 * No secrets, no PII, no I/O here.
 */

/** Vendor subscription plans. Prices are launch defaults — admin can change
 *  the DB rows (vendor_plans) without a code deploy. */
export const VENDOR_PLANS = [
  { code: "free", name: "Free listing", pricePkr: 0, periodDays: 0,
    featured: false, maxPhotos: 6, maxPackages: 3,
    perks: ["Public profile + packages", "Availability calendar", "Token bookings + contract"] },
  { code: "featured_monthly", name: "Featured monthly", pricePkr: 3000, periodDays: 30,
    featured: true, maxPhotos: 20, maxPackages: 8,
    perks: ["Featured badge + top of search", "20 photos, 8 packages", "Platform-deal coupon eligibility"] },
  { code: "featured_season", name: "Featured wedding season", pricePkr: 12000, periodDays: 180,
    featured: true, maxPhotos: 30, maxPackages: 12,
    perks: ["Featured for a full season", "30 photos, 12 packages", "Priority support"] },
];

export function planByCode(code) {
  return VENDOR_PLANS.find((p) => p.code === code) ?? VENDOR_PLANS[0];
}

/** A subscription is active only inside its paid window. */
export function isSubscriptionActive(sub, nowIso = new Date().toISOString()) {
  if (!sub || sub.status !== "active") return false;
  const now = Date.parse(nowIso);
  const start = sub.starts_at ? Date.parse(sub.starts_at) : 0;
  const end = sub.ends_at ? Date.parse(sub.ends_at) : Infinity;
  return Number.isFinite(now) && now >= start && now < end;
}

/** Featured = admin-set featured_until in future OR active featured plan. */
export function isFeatured(vendor, nowIso = new Date().toISOString()) {
  const now = Date.parse(nowIso);
  if (vendor?.featuredUntil && Date.parse(vendor.featuredUntil) > now) return true;
  if (vendor?.featured_until && Date.parse(vendor.featured_until) > now) return true;
  return Boolean(vendor?.subscription && planByCode(vendor.subscription.plan_code).featured
    && isSubscriptionActive(vendor.subscription, nowIso));
}

/** Featured first, then the existing recommended score. Stable, no mutation. */
export function sortFeaturedFirst(vendors, nowIso = new Date().toISOString()) {
  const score = (v) => (v.rating ?? 0) * Math.log10((v.reviews ?? 0) + 10);
  return [...vendors].sort((a, b) =>
    Number(isFeatured(b, nowIso)) - Number(isFeatured(a, nowIso)) || score(b) - score(a));
}

export function subscriptionEndsAt(planCode, fromIso = new Date().toISOString()) {
  const plan = planByCode(planCode);
  if (!plan.periodDays) return null;
  const t = new Date(fromIso);
  t.setUTCDate(t.getUTCDate() + plan.periodDays);
  return t.toISOString();
}

/** Commission guardrails: platform settings can never leave 0–50%. */
export function clampCommissionRate(rate, fallback = 0.1) {
  const n = Number(rate);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(0.5, Math.max(0, n));
}

/** Category default commission (venues lower, services higher — Shadiyana-style
 *  ranges, our own numbers). Admin per-vendor rate always wins. */
export function defaultCommissionForCategory(category) {
  const c = String(category ?? "").toLowerCase();
  if (c.includes("hall") || c.includes("marquee") || c.includes("venue")) return 0.05;
  if (c.includes("cater")) return 0.07;
  if (c.includes("decor")) return 0.08;
  return 0.1;
}

/**
 * Coupon / platform-deal validation. Coupons are the anti-bypass exclusive:
 * the discount exists only inside a platform token booking.
 * coupon: { code, kind:'percent'|'fixed', value, min_total_pkr, max_discount_pkr,
 *           starts_at, ends_at, max_uses, uses_count, per_user_limit,
 *           vendor_id, category, city, is_active }
 * ctx: { totalPkr, vendorId, category, city, userUses, nowIso }
 * Returns { ok, reason?, discountPkr, payablePkr } — never throws.
 */
export function validateCoupon(coupon, ctx = {}) {
  const total = Math.max(0, Math.round(Number(ctx.totalPkr) || 0));
  const fail = (reason) => ({ ok: false, reason, discountPkr: 0, payablePkr: total });
  if (!coupon) return fail("Coupon not found");
  if (coupon.is_active === false) return fail("Coupon is not active");
  const now = Date.parse(ctx.nowIso ?? new Date().toISOString());
  if (coupon.starts_at && now < Date.parse(coupon.starts_at)) return fail("Coupon not started yet");
  if (coupon.ends_at && now >= Date.parse(coupon.ends_at)) return fail("Coupon expired");
  if (coupon.max_uses != null && (coupon.uses_count ?? 0) >= coupon.max_uses)
    return fail("Coupon usage limit reached");
  if (coupon.per_user_limit != null && (ctx.userUses ?? 0) >= coupon.per_user_limit)
    return fail("You have already used this coupon");
  if (coupon.vendor_id && ctx.vendorId && coupon.vendor_id !== ctx.vendorId)
    return fail("Coupon is for a different vendor");
  if (coupon.category && ctx.category && coupon.category !== ctx.category)
    return fail("Coupon is for a different category");
  if (coupon.city && ctx.city && coupon.city !== ctx.city)
    return fail("Coupon is for a different city");
  if (coupon.min_total_pkr && total < coupon.min_total_pkr)
    return fail(`Coupon needs a booking of at least Rs ${coupon.min_total_pkr.toLocaleString("en-PK")}`);
  let discount = coupon.kind === "percent"
    ? Math.round(total * Math.min(90, Math.max(0, Number(coupon.value) || 0)) / 100)
    : Math.round(Number(coupon.value) || 0);
  if (coupon.max_discount_pkr) discount = Math.min(discount, coupon.max_discount_pkr);
  // A coupon can never make a booking free/negative or exceed the total.
  discount = Math.max(0, Math.min(discount, total));
  if (discount <= 0) return fail("Coupon gives no discount on this booking");
  return { ok: true, discountPkr: discount, payablePkr: total - discount };
}

/** Normalise user-typed codes: uppercase, strip spaces/dashes at edges. */
export function normaliseCouponCode(raw) {
  return String(raw ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40);
}
