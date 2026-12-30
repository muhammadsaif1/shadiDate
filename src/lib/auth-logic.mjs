/**
 * Phase 5 pure auth/account logic (unit-tested, shared client/server).
 * No secrets, no I/O. Supabase Auth owns passwords + email OTP codes
 * (hashed server-side, expiry + single-use enforced by Supabase) — this
 * module only validates inputs and drives client-side cooldown/throttle UI.
 */

export const PASSWORD_MIN_LENGTH = 10;
export const OTP_LENGTH = 6;
export const OTP_RESEND_COOLDOWN_MS = 60_000;
export const OTP_MAX_ATTEMPTS = 5;

/** Password rules: min 10 chars, upper + lower + digit. */
export function validatePassword(password) {
  const pw = typeof password === "string" ? password : "";
  const rules = {
    length: pw.length >= PASSWORD_MIN_LENGTH,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    digit: /\d/.test(pw),
  };
  const errors = [];
  if (!rules.length) errors.push(`At least ${PASSWORD_MIN_LENGTH} characters`);
  if (!rules.upper) errors.push("One uppercase letter");
  if (!rules.lower) errors.push("One lowercase letter");
  if (!rules.digit) errors.push("One number");
  return { ok: errors.length === 0, rules, errors };
}

export function passwordsMatch(password, confirm) {
  return typeof password === "string" && password.length > 0 && password === confirm;
}

/** Trim + collapse spaces; 3–120 chars, must contain a letter. */
export function validateFullName(name) {
  const value = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (value.length < 3) return { ok: false, value, error: "Enter your full name (at least 3 characters)" };
  if (value.length > 120) return { ok: false, value, error: "Name is too long" };
  if (!/[A-Za-z\u0600-\u06FF]/.test(value)) return { ok: false, value, error: "Enter your full name" };
  return { ok: true, value, error: "" };
}

/** Normalise (trim + lowercase) and shape-check an email. */
export function validateEmail(email) {
  const value = typeof email === "string" ? email.trim().toLowerCase() : "";
  const ok = value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
  return { ok, value, error: ok ? "" : "Enter a valid email address" };
}

/** Optional phone: blank is fine; otherwise 10–15 digits (+, spaces, - ok). */
export function validatePhone(phone) {
  const value = typeof phone === "string" ? phone.trim() : "";
  if (!value) return { ok: true, value, error: "" };
  const digits = value.replace(/\D/g, "");
  const ok = /^\+?[\d\s-]+$/.test(value) && digits.length >= 10 && digits.length <= 15;
  return { ok, value, error: ok ? "" : "Enter a valid phone number" };
}

export function isOtpCode(code) {
  return typeof code === "string" && new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code.trim());
}

/** Milliseconds left before a resend is allowed (0 = allowed now). */
export function otpCooldownRemainingMs(lastSentAtMs, nowMs = Date.now(),
  cooldownMs = OTP_RESEND_COOLDOWN_MS) {
  if (!lastSentAtMs || !Number.isFinite(lastSentAtMs)) return 0;
  return Math.max(0, cooldownMs - (nowMs - lastSentAtMs));
}

export function canResendOtp(lastSentAtMs, nowMs = Date.now()) {
  return otpCooldownRemainingMs(lastSentAtMs, nowMs) === 0;
}

export function otpAttemptsLeft(usedAttempts, maxAttempts = OTP_MAX_ATTEMPTS) {
  const used = Number.isFinite(usedAttempts) ? Math.max(0, Math.floor(usedAttempts)) : 0;
  return Math.max(0, maxAttempts - used);
}

export function isOtpLocked(usedAttempts, maxAttempts = OTP_MAX_ATTEMPTS) {
  return otpAttemptsLeft(usedAttempts, maxAttempts) === 0;
}

/**
 * Client login throttle: first 3 failures free, then a growing pause
 * (5s, 10s, 20s, … capped at 60s). Server guard + Supabase limits are
 * the real enforcement; this only slows credential stuffing in the UI.
 */
export function loginThrottleDelayMs(failedAttempts) {
  const n = Number.isFinite(failedAttempts) ? Math.floor(failedAttempts) : 0;
  if (n < 3) return 0;
  return Math.min(60_000, 5_000 * 2 ** (n - 3));
}

/**
 * Supabase anti-enumeration: signUp for an already-registered email
 * returns an obfuscated user with an empty identities array and sends
 * no email. Detect it so the UI can say "account may already exist".
 */
export function isDuplicateSignupUser(user) {
  return Boolean(user) && Array.isArray(user.identities) && user.identities.length === 0;
}

/** Avatar initials from a name, falling back to the email local part. */
export function initials(name, email = "") {
  const source = (typeof name === "string" && name.trim())
    ? name.trim()
    : (typeof email === "string" ? email.split("@")[0].replace(/[._-]+/g, " ").trim() : "");
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/** Only same-site absolute paths may be used as post-login redirects. */
export function safeNextPath(next, fallback = "/dashboard") {
  if (typeof next !== "string") return fallback;
  const value = next.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}

/** Client-side pagination over already-fetched rows (page is 1-based). */
export function paginate(items, page = 1, pageSize = 20) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Math.floor(pageSize) || 20);
  const totalPages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(totalPages, Math.max(1, Math.floor(page) || 1));
  const start = (current - 1) * size;
  return {
    rows: list.slice(start, start + size),
    page: current, pageSize: size, totalPages, total: list.length,
  };
}
