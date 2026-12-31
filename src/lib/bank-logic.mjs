/**
 * Phase 6 pure payment/bank logic (unit-tested, shared client/server).
 * No secrets, no I/O, no invented bank details or prices here.
 * Encryption lives server-only in src/lib/bank.ts.
 */

/* ------------------------------ IBAN (PK) ------------------------------ */

/** Strip spaces/dashes, uppercase. Returns "" for non-strings. */
export function normalizeIban(raw) {
  return String(raw ?? "").replace(/[\s-]/g, "").toUpperCase();
}

/** ISO 13616 mod-97 of an alphanumeric string (letters A=10 … Z=35). */
export function ibanMod97(value) {
  let remainder = 0;
  for (const ch of String(value ?? "")) {
    const digits = ch >= "A" && ch <= "Z"
      ? String(ch.charCodeAt(0) - 55)
      : ch >= "0" && ch <= "9" ? ch : null;
    if (digits === null) return -1;
    for (const d of digits) remainder = (remainder * 10 + Number(d)) % 97;
  }
  return remainder;
}

/**
 * Pakistani IBAN: PK + 2 check digits + 4-letter bank code + 16-character
 * BBAN (account identifier) = 24 characters, mod-97 checksum must be 1.
 * Returns { ok, iban?, reason? } — reason is a stable code, UI translates.
 */
export function validatePkIban(raw) {
  const iban = normalizeIban(raw);
  if (!iban) return { ok: false, reason: "required" };
  if (!iban.startsWith("PK")) return { ok: false, reason: "country" };
  if (iban.length !== 24) return { ok: false, reason: "length" };
  if (!/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(iban))
    return { ok: false, reason: "format" };
  if (ibanMod97(iban.slice(4) + iban.slice(0, 4)) !== 1)
    return { ok: false, reason: "checksum" };
  return { ok: true, iban };
}

export const isValidPkIban = (raw) => validatePkIban(raw).ok;

/** Display grouping: PK36 SCBL 0000 0011 2345 6702 */
export function formatIban(raw) {
  const iban = normalizeIban(raw);
  return iban.replace(/(.{4})/g, "$1 ").trim();
}

/** Masked IBAN for lists: bank code + last 4 only, e.g. PK•• SCBL •••• 6702 */
export function maskIban(raw) {
  const iban = normalizeIban(raw);
  if (iban.length < 8) return "PK•• •••• ••••";
  return `PK•• ${iban.slice(4, 8)} •••• ${iban.slice(-4)}`;
}

/* --------------------------- account numbers --------------------------- */

/** Normalise a plain account number: digits/letters only, uppercase. */
export function normalizeAccountNumber(raw) {
  return String(raw ?? "").replace(/[\s-]/g, "").toUpperCase();
}

/** Plain account numbers vary by bank; accept 6–24 alphanumerics. */
export function validateAccountNumber(raw) {
  const value = normalizeAccountNumber(raw);
  if (!value) return { ok: false, reason: "required" };
  if (!/^[A-Z0-9]{6,24}$/.test(value)) return { ok: false, reason: "format" };
  return { ok: true, value };
}

/** Masked account number: ••••1234 (last 4 only). */
export function maskAccountNumber(raw) {
  const value = normalizeAccountNumber(raw);
  if (value.length <= 4) return "••••";
  return `••••${value.slice(-4)}`;
}

export const last4 = (raw) => normalizeAccountNumber(raw).slice(-4);

/* ------------------------- payment submissions ------------------------- */

export const PAYMENT_STATUSES =
  ["pending", "verified", "rejected", "cancelled", "expired"];

/**
 * Allowed submission transitions. Only a pending submission can be decided;
 * verified/rejected/cancelled/expired are terminal (a rejected payer submits
 * a NEW submission, history is never rewritten).
 */
const PAYMENT_TRANSITIONS = {
  pending: ["verified", "rejected", "cancelled", "expired"],
  verified: [],
  rejected: [],
  cancelled: [],
  expired: [],
};

export function canTransitionPayment(from, to) {
  if (from === to) return PAYMENT_STATUSES.includes(from);
  return (PAYMENT_TRANSITIONS[from] ?? []).includes(to);
}

export const isTerminalPayment = (status) =>
  ["verified", "rejected", "cancelled", "expired"].includes(status);

/** Premium request lifecycle mirrors submissions (approved == verified). */
export const PREMIUM_STATUSES =
  ["pending", "approved", "rejected", "cancelled", "expired"];
const PREMIUM_TRANSITIONS = {
  pending: ["approved", "rejected", "cancelled", "expired"],
  approved: [],
  rejected: [],
  cancelled: [],
  expired: [],
};
export function canTransitionPremium(from, to) {
  if (from === to) return PREMIUM_STATUSES.includes(from);
  return (PREMIUM_TRANSITIONS[from] ?? []).includes(to);
}

/** Normalise a transaction reference for duplicate detection. */
export function normalizeTxnReference(raw) {
  return String(raw ?? "").trim().toUpperCase().replace(/[\s-]/g, "");
}

export function validateTxnReference(raw) {
  const value = String(raw ?? "").trim();
  if (value.length < 3) return { ok: false, reason: "required" };
  if (value.length > 80) return { ok: false, reason: "too_long" };
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/.test(value))
    return { ok: false, reason: "format" };
  return { ok: true, value };
}

/** Pending submissions / screenshots are temporary: 14-day window. */
export const PAYMENT_EXPIRY_DAYS = 14;
export function paymentExpiresAt(fromIso = new Date().toISOString()) {
  const t = Date.parse(fromIso);
  if (!Number.isFinite(t)) return null;
  return new Date(t + PAYMENT_EXPIRY_DAYS * 86_400_000).toISOString();
}
export function isPaymentExpired(submission, nowIso = new Date().toISOString()) {
  if (!submission || submission.status !== "pending") return false;
  const expiry = submission.expires_at
    ?? paymentExpiresAt(submission.created_at ?? "");
  return Boolean(expiry) && Date.parse(nowIso) >= Date.parse(expiry);
}
/** Screenshot file must be deleted once decided, or past its expiry. */
export function shouldDeleteScreenshot(submission, nowIso = new Date().toISOString()) {
  if (!submission?.screenshot_path) return false;
  if (isTerminalPayment(submission.status)) return true;
  const expiry = submission.screenshot_expires_at ?? submission.expires_at;
  return Boolean(expiry) && Date.parse(nowIso) >= Date.parse(expiry);
}

/* --------------------------- self-booking ------------------------------ */

/** A vendor owner can never book their own vendor (fraud / fake demand). */
export function isSelfBooking(customerId, vendorOwnerId) {
  return Boolean(customerId && vendorOwnerId && customerId === vendorOwnerId);
}
export function selfBookingGuard(customerId, vendorOwnerId) {
  return isSelfBooking(customerId, vendorOwnerId)
    ? { ok: false, reason: "self_booking" }
    : { ok: true };
}

/** Admin must never verify a payment they made or that pays their vendor. */
export function canAdminVerify({ adminId, payerId, payeeOwnerId } = {}) {
  if (!adminId) return { ok: false, reason: "not_admin" };
  if (adminId === payerId) return { ok: false, reason: "self_verification" };
  if (payeeOwnerId && adminId === payeeOwnerId)
    return { ok: false, reason: "self_verification" };
  return { ok: true };
}

/* --------------------------- destination pick -------------------------- */

/** Vendor's chosen account: active default first, else first active. */
export function pickDestinationAccount(accounts) {
  const active = (accounts ?? []).filter((a) => a && a.is_active !== false);
  return active.find((a) => a.is_default) ?? active[0] ?? null;
}

/** Claimed amount must equal the server-derived expected amount. */
export function amountMatches(claimedPkr, expectedPkr) {
  const claimed = Number(claimedPkr);
  const expected = Number(expectedPkr);
  return Number.isInteger(claimed) && Number.isInteger(expected)
    && expected > 0 && claimed === expected;
}

/** True when a Supabase/PostgREST error means migration 0007 not run yet. */
export function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? "");
  const message = String(error.message ?? "").toLowerCase();
  return code === "42P01" || code === "PGRST205" || code === "PGRST204"
    || message.includes("could not find the table")
    || message.includes("relation") && message.includes("does not exist")
    || message.includes("schema cache");
}
