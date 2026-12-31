/** Route smoke test: node scripts/smoke.mjs [baseUrl] (default localhost:3000) */
const base = process.argv[2] || "http://localhost:3000";
const routes = ["/","/vendors","/vendors?city=Hyderabad","/plan","/compare","/login",
  "/cities/hyderabad","/cities/sukkur/photographers","/sitemap.xml","/robots.txt",
  "/api/health","/api/vendors","/register","/privacy","/terms","/help",
  "/contract/SD-TEST","/planner","/notifications",
  "/vendor/payouts","/admin/analytics","/dashboard","/guides","/guides/hyderabad",
  "/faq","/for-vendors","/offline","/manifest.webmanifest","/admin/settings",
  "/disputes","/admin/disputes"];
let failed = 0;
for (const r of routes) {
  try {
    const res = await fetch(base + r);
    const ok = res.status >= 200 && res.status < 400;
    console.log(`${ok ? "OK " : "FAIL"} ${res.status} ${r}`);
    if (!ok) failed++;
  } catch (e) { console.log(`FAIL --- ${r} ${e.message}`); failed++; }
}
// AI assistant fallback + booking/coupon fail-closed (no demo data)
const ai = await fetch(base + "/api/ai/assistant", { method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "Hyderabad mein hall kitna hai?" }) });
console.log(`${ai.ok ? "OK " : "FAIL"} ${ai.status} POST /api/ai/assistant`);
if (!ai.ok) failed++;
const bk = await fetch(base + "/api/bookings", { method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ vendorSlug: "no-such-vendor",
    eventDate: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
    method: "easypaisa", paymentReference: "SMOKE-1" }) });
const bkOk = [400,401,403,404,503].includes(bk.status);
console.log(`${bkOk ? "OK " : "FAIL"} ${bk.status} POST /api/bookings (fail-closed, no demo)`);
if (!bkOk) failed++;

const coupon = await fetch(base + "/api/coupons/validate", { method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ code: "NOSUCHCODE", vendorSlug: "no-such-vendor" }) });
const couponOk = coupon.status !== 500;
console.log(`${couponOk ? "OK " : "FAIL"} ${coupon.status} POST /api/coupons/validate (no demo deals)`);
if (!couponOk) failed++;
const wh = await fetch(base + "/api/webhooks/payment", { method: "POST",
  headers: { "Content-Type": "application/json" }, body: "{}" });
const whOk = [401, 503].includes(wh.status); // unsigned/unconfigured must fail closed
console.log(`${whOk ? "OK " : "FAIL"} ${wh.status} POST /api/webhooks/payment (fail-closed)`);
if (!whOk) failed++;
// Disputes fail closed without auth/config (401/503), never 500/blank.
for (const [label, path, init] of [
  ["GET /api/disputes", "/api/disputes", undefined],
  ["GET /api/admin/disputes", "/api/admin/disputes", undefined],
  ["POST /api/disputes", "/api/disputes", { method: "POST",
    headers: { "Content-Type": "application/json" }, body: "{}" }],
]) {
  const r = await fetch(base + path, init);
  const ok = [400, 401, 403, 503].includes(r.status);
  console.log(`${ok ? "OK " : "FAIL"} ${r.status} ${label} (fail-closed)`);
  if (!ok) failed++;
}
const home = await fetch(base + "/");
const csp = home.headers.get("content-security-policy") || "";
const cspOk = csp.includes("nonce-") && !/script-src[^;]*unsafe-inline/.test(csp);
console.log(`${cspOk ? "OK " : "FAIL"} CSP nonce, no script unsafe-inline`);
if (!cspOk) failed++;
console.log(failed ? `SMOKE FAILED: ${failed}` : "SMOKE PASSED");
process.exit(failed ? 1 : 0);
