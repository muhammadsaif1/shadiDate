import { test } from "node:test";
import assert from "node:assert/strict";
import { planBudget, recommendVendors, generateDescription, summariseReviews, assistantAnswer, detectLang } from "../src/lib/ai/logic.ts";
import { filterVendors, parseFilters, isFreeOn } from "../src/lib/search.ts";
import { createPaymentIntent, reminderDates } from "../src/lib/payments.ts";
import { resolveTheme } from "../src/lib/theme.ts";
// Synthetic test fixtures only (not app data — Phase 5 removed all demo vendors).
function fixtureVendors() {
  const base = { area: "Test Area", rating: 4.5, reviews: 10, commissionRate: 0.1,
    description: "", gallery: [], packages: [], reviewList: [], blockedDates: [], bookedDates: [] };
  return [
    { ...base, id: "v1", slug: "hall-hyd", businessName: "Hall Hyd", category: "Halls & Marquees", city: "Hyderabad", startingPricePkr: 300000, capacity: 800, blockedDates: ["2099-01-10"] },
    { ...base, id: "v2", slug: "photo-hyd", businessName: "Photo Hyd", category: "Photographers", city: "Hyderabad", startingPricePkr: 50000 },
    { ...base, id: "v3", slug: "hall-suk", businessName: "Hall Suk", category: "Halls & Marquees", city: "Sukkur", startingPricePkr: 200000, capacity: 600 },
    { ...base, id: "v4", slug: "cater-hyd", businessName: "Cater Hyd", category: "Caterers", city: "Hyderabad", startingPricePkr: 180000, capacity: 1000 },
  ];
}

test("budget planner splits sum to total and token is 20%", () => {
  const p = planBudget({ totalPkr: 600000, guests: 400, city: "Hyderabad", events: ["Baraat"] });
  assert.equal(p.lines.reduce((s, l) => s + l.amountPkr, 0), 600000);
  assert.equal(p.tokenPkr, 120000);
  assert.equal(p.perGuestPkr, 1500);
});
test("recommendations respect city, date availability and budget", () => {
  const vendors = fixtureVendors();
  const recs = recommendVendors(vendors, { city: "Hyderabad", budgetPkr: 400000, guests: 500 });
  assert.ok(recs.length > 0);
  assert.ok(recs.every((r) => r.vendor.city === "Hyderabad"));
  const blocked = vendors[0].blockedDates[0];
  const onBlocked = recommendVendors(vendors, { city: vendors[0].city, date: blocked });
  assert.ok(!onBlocked.some((r) => r.vendor.id === vendors[0].id));
});
test("description generator and review summary fallbacks", () => {
  const d = generateDescription({ businessName: "Royal Marquee", category: "Halls & Marquees", city: "Hyderabad", area: "Qasimabad" });
  assert.match(d, /Royal Marquee/); assert.match(d, /20% token/);
  assert.match(summariseReviews([]), /No reviews yet/);
  assert.match(summariseReviews([{ rating: 5, body: "great" }]), /5\.0\/5/);
});
test("assistant answers in English, Urdu script and Roman Urdu", () => {
  assert.equal(detectLang("What is token booking?"), "en");
  assert.equal(detectLang("ٹوکن بکنگ کیا ہے؟"), "ur");
  assert.equal(detectLang("Hyderabad mein hall kitna hai?"), "roman");
  assert.match(assistantAnswer("token booking kaise hoti hai").answer, /token/i);
  assert.match(assistantAnswer("Which cities do you serve?").answer, /Hyderabad/);
});
test("search filters: date availability, budget, guests, pagination", () => {
  const vendors = fixtureVendors();
  assert.equal(vendors.length, 4);
  const hyd = filterVendors(vendors, { city: "Hyderabad" });
  assert.ok(hyd.items.every((v) => v.city === "Hyderabad"));
  const cheap = filterVendors(vendors, { maxBudget: 60000 });
  assert.ok(cheap.items.every((v) => v.startingPricePkr <= 60000));
  const big = filterVendors(vendors, { minGuests: 700 });
  assert.ok(big.items.every((v) => (v.capacity ?? 0) >= 700));
  const v = vendors[0];
  assert.equal(isFreeOn(v, v.blockedDates[0]), false);
  assert.equal(isFreeOn(v, "2099-01-01"), true);
  const page2 = filterVendors(vendors, { page: 2, pageSize: 2 });
  assert.equal(page2.pages, 2); assert.equal(page2.items.length, 2);
  assert.deepEqual(parseFilters({ date: "bad", budget: "-5" }).date, undefined);
});
test("payment intent + reminder schedule", () => {
  assert.equal(createPaymentIntent("easypaisa", 16000).status, "pending_verification");
  assert.equal(createPaymentIntent("gateway", 16000).status, "pending_gateway");
  const r = reminderDates("2027-02-14");
  assert.equal(r.length, 4);
  assert.equal(r[3].remindOn, "2027-02-14");
  assert.equal(r[0].remindOn, "2027-01-31");
});
test("theme resolver: stored wins, else system", () => {
  assert.equal(resolveTheme("dark", false), "dark");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme(null, true), "dark");
  assert.equal(resolveTheme("bogus", false), "light");
});
