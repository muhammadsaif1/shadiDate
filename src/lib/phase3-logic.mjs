/**
 * Phase 3 pure logic — plain ESM so node:test imports the REAL code (no copy).
 * Cancellation/refund, date-hold expiry, planner math, payouts, analytics,
 * notifications/templates, CSV safety. No imports, no secrets, no PII.
 */
const DAY = 86_400_000;
/** @typedef {Record<string, any>} Row */
export const HOLD_HOURS = 48;

function parseDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) return null;
  const t = Date.parse(d + "T00:00:00Z");
  return Number.isNaN(t) ? null : t;
}
export function daysUntil(eventDate, today) {
  const e = parseDate(eventDate); const t = parseDate(today ?? new Date().toISOString().slice(0, 10));
  if (e === null || t === null) return null;
  return Math.round((e - t) / DAY);
}

/**
 * Cancellation policy (shown to families before token payment):
 * vendor/admin cancels -> 100% token refund. Customer cancels:
 * >=30d before event 90% (10% processing), 15-29d 50%, 7-14d 25%, <7d 0%.
 * Unpaid holds (enquiry/token_pending) cost nothing to cancel.
 */
/** @param {{status:string,eventDate:string,today?:string,tokenPkr:number,cancelledBy?:string}} input */
export function refundQuote({ status, eventDate, today, tokenPkr, cancelledBy = "customer" }) {
  const token = Math.max(0, Math.round(Number(tokenPkr) || 0));
  if (["completed", "cancelled", "refunded"].includes(status))
    return { refundPkr: 0, refundRate: 0, cancellable: false, reason: "Booking is already closed" };
  if (["enquiry", "token_pending"].includes(status))
    return { refundPkr: 0, refundRate: 0, cancellable: true, reason: "No verified token paid yet — free cancellation" };
  if (cancelledBy === "vendor" || cancelledBy === "admin")
    return { refundPkr: token, refundRate: 1, cancellable: true, reason: "Vendor/platform cancellation — full token refund" };
  const d = daysUntil(eventDate, today);
  if (d === null) return { refundPkr: 0, refundRate: 0, cancellable: false, reason: "Invalid event date" };
  if (d < 0) return { refundPkr: 0, refundRate: 0, cancellable: false, reason: "Event date has passed" };
  const rate = d >= 30 ? 0.9 : d >= 15 ? 0.5 : d >= 7 ? 0.25 : 0;
  return {
    refundPkr: Math.round(token * rate), refundRate: rate, cancellable: true, daysBefore: d,
    reason: rate === 0 ? "Less than 7 days before event — token is non-refundable"
      : `${Math.round(rate * 100)}% of token refundable (${d} days before event)`,
  };
}

export function holdExpiresAt(createdAtIso, hours = HOLD_HOURS) {
  const t = Date.parse(createdAtIso);
  if (Number.isNaN(t)) return null;
  return new Date(t + hours * 3_600_000).toISOString();
}
export function isHoldExpired(booking, nowIso) {
  if (!["enquiry", "token_pending"].includes(booking.status)) return false;
  const exp = booking.holdExpiresAt ?? holdExpiresAt(booking.createdAt);
  if (!exp) return false;
  return Date.parse(nowIso ?? new Date().toISOString()) >= Date.parse(exp);
}
export function expireHolds(bookings, nowIso) {
  return bookings.map((b) => isHoldExpired(b, nowIso)
    ? { ...b, status: "cancelled", cancelReason: "hold_expired" } : b);
}

/** Budget tracker: planned vs actual per category + totals. */
/** @param {{category:string,plannedPkr:number,actualPkr:number}[]} items */
export function budgetSummary(items) {
  const clean = (items ?? []).map((i) => ({
    category: String(i.category ?? "Other").slice(0, 60),
    plannedPkr: Math.max(0, Math.round(Number(i.plannedPkr) || 0)),
    actualPkr: Math.max(0, Math.round(Number(i.actualPkr) || 0)),
  }));
  const planned = clean.reduce((s, i) => s + i.plannedPkr, 0);
  const actual = clean.reduce((s, i) => s + i.actualPkr, 0);
  return {
    items: clean.map((i) => ({ ...i, variancePkr: i.plannedPkr - i.actualPkr,
      usedPct: i.plannedPkr ? Math.min(999, Math.round((i.actualPkr / i.plannedPkr) * 100)) : 0 })),
    plannedPkr: planned, actualPkr: actual, remainingPkr: planned - actual,
    usedPct: planned ? Math.round((actual / planned) * 100) : 0,
    overBudget: actual > planned,
  };
}
/** @param {{done:boolean}[]} items */
export function checklistProgress(items) {
  const list = items ?? [];
  const done = list.filter((i) => i.done).length;
  return { total: list.length, done, pct: list.length ? Math.round((done / list.length) * 100) : 0 };
}
/** Guest planner: expected turnout + catering/seating estimate. */
/** @param {{name:string,invited:number,confirmed:number}[]} groups @param {{turnoutRate?:number,perGuestPkr?:number}} [opts] */
export function guestPlan(groups, opts = {}) {
  const list = (groups ?? []).map((g) => ({
    name: String(g.name ?? "Guests").slice(0, 60),
    invited: Math.max(0, Math.round(Number(g.invited) || 0)),
    confirmed: Math.max(0, Math.round(Number(g.confirmed) || 0)),
  }));
  const invited = list.reduce((s, g) => s + g.invited, 0);
  const confirmed = list.reduce((s, g) => s + Math.min(g.confirmed, g.invited || g.confirmed), 0);
  const turnoutRate = opts.turnoutRate ?? 0.8;
  const expected = confirmed > 0 ? confirmed : Math.round(invited * turnoutRate);
  const perGuestPkr = Math.max(0, Math.round(Number(opts.perGuestPkr) || 0));
  return { groups: list, invited, confirmed, expected,
    tablesOf10: Math.ceil(expected / 10), cateringEstimatePkr: expected * perGuestPkr };
}

/** Vendor payout statement from bookings (token collected via platform). */
/** @param {Row[]} bookings */
export function payoutStatement(bookings) {
  const rows = (bookings ?? []).map((b) => {
    const total = Math.max(0, Math.round(Number(b.totalPkr ?? b.total_pkr) || 0));
    const token = Math.max(0, Math.round(Number(b.tokenPkr ?? b.token_pkr) || 0));
    const commission = Math.max(0, Math.round(Number(b.commissionPkr ?? b.commission_pkr) || 0));
    const paid = ["token_paid", "confirmed", "completed"].includes(b.status);
    return { code: b.code ?? b.booking_code ?? "", eventDate: b.eventDate ?? b.event_date ?? "",
      status: b.status, totalPkr: total, tokenPkr: paid ? token : 0,
      commissionPkr: paid ? commission : 0,
      vendorNetPkr: paid ? total - commission : 0,
      balanceDuePkr: paid ? total - token : 0,
      payoutDuePkr: b.status === "completed" ? Math.max(0, token - commission) : 0 };
  });
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  return { rows, totals: { bookings: rows.length, grossPkr: sum("totalPkr"),
    tokenCollectedPkr: sum("tokenPkr"), commissionPkr: sum("commissionPkr"),
    vendorNetPkr: sum("vendorNetPkr"), balanceDuePkr: sum("balanceDuePkr"),
    payoutDuePkr: sum("payoutDuePkr") } };
}

/** Admin analytics aggregation (live DB rows only). */
/** @param {{bookings?:Row[],vendors?:Row[],nic?:Row[]}} input */
export function aggregateAnalytics({ bookings = [], vendors = [], nic = [] }) {
  const paid = bookings.filter((b) => ["token_paid", "confirmed", "completed"].includes(b.status));
  const by = (rows, key) => rows.reduce((m, r) => {
    const k = String(r[key] ?? "Unknown"); m[k] = (m[k] ?? 0) + 1; return m;
  }, {});
  const num = (b, a, c) => Number(b[a] ?? b[c]) || 0;
  return {
    totalBookings: bookings.length,
    paidBookings: paid.length,
    tokenCollectedPkr: paid.reduce((s, b) => s + num(b, "tokenPkr", "token_pkr"), 0),
    commissionPkr: paid.reduce((s, b) => s + num(b, "commissionPkr", "commission_pkr"), 0),
    grossPkr: paid.reduce((s, b) => s + num(b, "totalPkr", "total_pkr"), 0),
    bookingsByStatus: by(bookings, "status"),
    vendorsByCity: by(vendors, "city"),
    vendorsByCategory: by(vendors, "category"),
    vendorsByStatus: by(vendors, "status"),
    nicByStatus: by(nic, "status"),
    disputesOpen: bookings.filter((b) => b.disputeStatus === "open" || b.dispute_status === "open").length,
  };
}

const TEMPLATES = {
  booking_created: { en: "Booking {code} created for {date}. Pay the token to lock your date.",
    ur: "بکنگ {code} تاریخ {date} کے لیے بن گئی ہے۔ تاریخ لاک کرنے کے لیے ٹوکن ادا کریں۔" },
  token_verified: { en: "Token verified for booking {code}. Your date {date} is locked. Contract issued.",
    ur: "بکنگ {code} کا ٹوکن تصدیق ہو گیا۔ آپ کی تاریخ {date} لاک ہو گئی ہے۔ معاہدہ جاری کر دیا گیا ہے۔" },
  booking_confirmed: { en: "Vendor confirmed booking {code} for {date}.",
    ur: "وینڈر نے بکنگ {code} تاریخ {date} کے لیے تصدیق کر دی ہے۔" },
  booking_cancelled: { en: "Booking {code} was cancelled. Refund: Rs {refund}.",
    ur: "بکنگ {code} منسوخ ہو گئی ہے۔ رقم واپسی: {refund} روپے۔" },
  hold_expiring: { en: "Your date hold for booking {code} expires soon. Pay the token to keep {date}.",
    ur: "بکنگ {code} کی تاریخ کی مہلت ختم ہونے والی ہے۔ {date} رکھنے کے لیے ٹوکن ادا کریں۔" },
  reminder: { en: "Reminder for booking {code}: event on {date}. Balance due before the event.",
    ur: "بکنگ {code} کی یاد دہانی: تقریب {date} کو ہے۔ تقریب سے پہلے بقایا ادا کریں۔" },
  dispute_opened: { en: "A dispute was opened on booking {code}. Our team will review it.",
    ur: "بکنگ {code} پر تنازع کھل گیا ہے۔ ہماری ٹیم جائزہ لے گی۔" },
  dispute_updated: { en: "There is an update on the dispute for booking {code}. Please review and respond.",
    ur: "بکنگ {code} کے تنازع پر نئی معلومات ہیں۔ براہ کرم جائزہ لیں اور جواب دیں۔" },
  dispute_resolved: { en: "The dispute for booking {code} has been decided. Open it to see the result.",
    ur: "بکنگ {code} کے تنازع کا فیصلہ ہو گیا ہے۔ نتیجہ دیکھنے کے لیے اسے کھولیں۔" },
  payment_verified: { en: "Your payment for booking {code} was verified. Thank you.",
    ur: "بکنگ {code} کی ادائیگی کی تصدیق ہو گئی ہے۔ شکریہ۔" },
  payment_rejected: { en: "Your payment for booking {code} could not be verified. Please check and resubmit.",
    ur: "بکنگ {code} کی ادائیگی کی تصدیق نہیں ہو سکی۔ براہ کرم جانچ کر دوبارہ جمع کریں۔" },
};
/** @param {string} kind @param {Record<string,unknown>} [vars] @param {string} [lang] */
export function renderTemplate(kind, vars = {}, lang = "en") {
  const t = TEMPLATES[kind] ?? TEMPLATES.reminder;
  return (t[lang] ?? t.en).replace(/\{(\w+)\}/g, (_, k) =>
    String(vars[k] ?? "").replace(/[<>]/g, "").slice(0, 80));
}
/** @param {string} kind @param {Record<string,unknown>} [vars] */
export function notificationFor(kind, vars = {}) {
  return { kind, title: renderTemplate(kind, vars, "en"), bodyUr: renderTemplate(kind, vars, "ur"),
    channels: ["in_app", "whatsapp_queued", "email_queued"] };
}

/** CSV with spreadsheet formula-injection defence. */
export function csvCell(value) {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export function toCsv(headers, rows) {
  return [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n") + "\n";
}
export const DEFAULT_CHECKLIST = [
  "Book hall / marquee", "Book photographer", "Book makeup artist", "Book decorator",
  "Book caterer", "Send invitations", "Confirm guest count", "Pay balance amounts",
  "Mehndi arrangements", "Baraat transport", "Walima arrangements", "Final vendor arrival times",
];
