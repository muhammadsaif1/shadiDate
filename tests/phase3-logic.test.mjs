import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  refundQuote, holdExpiresAt, isHoldExpired, expireHolds, budgetSummary,
  checklistProgress, guestPlan, payoutStatement, aggregateAnalytics,
  renderTemplate, notificationFor, csvCell, toCsv,
} from "../src/lib/phase3-logic.mjs";

const TODAY = "2026-12-30";
test("refund policy tiers", () => {
  const q = (eventDate, by = "customer", status = "token_paid") =>
    refundQuote({ status, eventDate, today: TODAY, tokenPkr: 20000, cancelledBy: by });
  assert.equal(q("2027-02-15").refundPkr, 18000); // >=30d: 90%
  assert.equal(q("2027-01-20").refundPkr, 10000); // 15-29d: 50%
  assert.equal(q("2027-01-08").refundPkr, 5000);  // 7-14d: 25%
  assert.equal(q("2027-01-03").refundPkr, 0);     // <7d: 0%
  assert.equal(q("2027-01-03", "vendor").refundPkr, 20000); // vendor: 100%
  assert.equal(q("2027-02-15", "customer", "token_pending").refundPkr, 0);
  assert.equal(q("2027-02-15", "customer", "token_pending").cancellable, true);
  assert.equal(q("2027-02-15", "customer", "completed").cancellable, false);
  assert.equal(q("2026-12-01").cancellable, false); // past
});
test("date-hold expiry", () => {
  assert.equal(holdExpiresAt("2026-12-30T00:00:00Z"), "2027-01-01T00:00:00.000Z");
  assert.equal(isHoldExpired({ status: "token_pending", createdAt: "2026-12-30T00:00:00Z" },
    "2027-01-01T00:00:01Z"), true);
  assert.equal(isHoldExpired({ status: "token_paid", createdAt: "2026-12-01T00:00:00Z" },
    "2027-01-01T00:00:00Z"), false);
  const out = expireHolds([
    { status: "enquiry", createdAt: "2026-12-01T00:00:00Z" },
    { status: "confirmed", createdAt: "2026-12-01T00:00:00Z" },
  ], "2026-12-30T00:00:00Z");
  assert.equal(out[0].status, "cancelled");
  assert.equal(out[1].status, "confirmed");
});
test("budget tracker + checklist + guests", () => {
  const b = budgetSummary([
    { category: "Hall", plannedPkr: 300000, actualPkr: 320000 },
    { category: "Photo", plannedPkr: 80000, actualPkr: 60000 },
  ]);
  assert.equal(b.plannedPkr, 380000); assert.equal(b.actualPkr, 380000);
  assert.equal(b.remainingPkr, 0); assert.equal(b.overBudget, false);
  assert.equal(budgetSummary([{ category: "X", plannedPkr: 100, actualPkr: 150 }]).overBudget, true);
  assert.deepEqual(checklistProgress([{ done: true }, { done: false }]), { total: 2, done: 1, pct: 50 });
  const g = guestPlan([{ name: "Family", invited: 200, confirmed: 150 },
    { name: "Friends", invited: 100, confirmed: 0 }], { perGuestPkr: 1200 });
  assert.equal(g.invited, 300); assert.equal(g.expected, 150);
  assert.equal(g.tablesOf10, 15); assert.equal(g.cateringEstimatePkr, 180000);
  assert.equal(guestPlan([{ name: "A", invited: 100, confirmed: 0 }]).expected, 80);
});
test("payout statement math", () => {
  const s = payoutStatement([
    { code: "SD-1", status: "completed", totalPkr: 100000, tokenPkr: 20000, commissionPkr: 10000 },
    { code: "SD-2", status: "token_paid", total_pkr: 300000, token_pkr: 60000, commission_pkr: 15000 },
    { code: "SD-3", status: "token_pending", totalPkr: 50000, tokenPkr: 10000, commissionPkr: 5000 },
  ]);
  assert.equal(s.totals.tokenCollectedPkr, 80000);
  assert.equal(s.totals.commissionPkr, 25000);
  assert.equal(s.totals.payoutDuePkr, 10000); // completed only: token - commission
  assert.equal(s.totals.balanceDuePkr, 320000);
});
test("analytics aggregation", () => {
  const a = aggregateAnalytics({
    bookings: [{ status: "token_paid", token_pkr: 20000, commission_pkr: 10000, total_pkr: 100000, dispute_status: "open" },
      { status: "cancelled", token_pkr: 0, commission_pkr: 0, total_pkr: 0 }],
    vendors: [{ city: "Hyderabad", category: "Photographers", status: "approved" },
      { city: "Hyderabad", category: "Halls & Marquees", status: "approved" }],
    nic: [{ status: "pending" }, { status: "verified" }],
  });
  assert.equal(a.paidBookings, 1); assert.equal(a.tokenCollectedPkr, 20000);
  assert.equal(a.vendorsByCity.Hyderabad, 2); assert.equal(a.disputesOpen, 1);
});
test("templates EN/UR + injection-safe vars", () => {
  assert.match(renderTemplate("token_verified", { code: "SD-ABC", date: "2027-02-01" }), /SD-ABC/);
  assert.match(renderTemplate("token_verified", { code: "SD-ABC", date: "2027-02-01" }, "ur"), /SD-ABC/);
  assert.doesNotMatch(renderTemplate("reminder", { code: "<script>", date: "x" }), /<script>/);
  assert.deepEqual(notificationFor("reminder", {}).channels,
    ["in_app", "whatsapp_queued", "email_queued"]);
});
test("CSV formula-injection defence", () => {
  assert.equal(csvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.match(toCsv(["a"], [["+cmd"]]), /'\+cmd/);
});
test("migration 0004 RLS + lifecycle security structure", () => {
  const sql = readFileSync("supabase/migrations/0004_phase3.sql", "utf8");
  for (const t of ["wedding_plans", "checklist_items", "budget_items", "guest_groups",
    "notifications", "message_outbox", "booking_events"])
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), t);
  assert.match(sql, /notifications_own_read/);
  assert.match(sql, /outbox_admin_read/);
  assert.match(sql, /hold_expires_at/);
  assert.doesNotMatch(sql, /create policy .*notifications.*for (insert|update|all)/);
});
test("phase3 routes guard auth/origin and export excludes NIC/contact", () => {
  const lifecycle = readFileSync("src/app/api/bookings/lifecycle/route.ts", "utf8");
  assert.match(lifecycle, /assertSameOrigin/);
  assert.match(lifecycle, /refundQuote/);
  const exp = readFileSync("src/app/api/admin/export/route.ts", "utf8");
  assert.match(exp, /getAdminUser/);
  assert.doesNotMatch(exp, /cnic|contact_phone|whatsapp/);
  const holds = readFileSync("src/app/api/cron/holds/route.ts", "utf8");
  assert.match(holds, /x-cron-secret/);
  for (const f of ["src/app/planner/page.tsx", "src/app/notifications/page.tsx",
    "src/app/vendor/payouts/page.tsx", "src/app/admin/analytics/page.tsx",
    "src/app/loading.tsx", "src/app/error.tsx", ".github/workflows/ci.yml", "vercel.json"])
    assert.ok(existsSync(f), f);
});
