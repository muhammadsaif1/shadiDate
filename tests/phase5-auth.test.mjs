import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validatePassword, passwordsMatch, validateFullName, validateEmail,
  validatePhone, isOtpCode, otpCooldownRemainingMs, canResendOtp,
  otpAttemptsLeft, isOtpLocked, loginThrottleDelayMs,
  isDuplicateSignupUser, initials, safeNextPath, paginate,
  OTP_RESEND_COOLDOWN_MS, OTP_MAX_ATTEMPTS,
} from "../src/lib/auth-logic.mjs";

test("password rules: min 10 + upper + lower + digit", () => {
  assert.equal(validatePassword("ShadiDate2026").ok, true);
  assert.equal(validatePassword("short1A").ok, false); // too short
  assert.deepEqual(validatePassword("alllowercase1").rules,
    { length: true, upper: false, lower: true, digit: true });
  assert.equal(validatePassword("ALLUPPERCASE1").rules.lower, false);
  assert.equal(validatePassword("NoDigitsHere").rules.digit, false);
  assert.equal(validatePassword("").ok, false);
  assert.equal(validatePassword(undefined).ok, false);
  assert.ok(validatePassword("abc").errors.length >= 3);
});

test("password confirmation must match and be non-empty", () => {
  assert.equal(passwordsMatch("ShadiDate2026", "ShadiDate2026"), true);
  assert.equal(passwordsMatch("ShadiDate2026", "shadidate2026"), false);
  assert.equal(passwordsMatch("", ""), false);
});

test("full name validation trims and collapses spaces", () => {
  assert.deepEqual(validateFullName("  Muhammad   Saif "),
    { ok: true, value: "Muhammad Saif", error: "" });
  assert.equal(validateFullName("Al").ok, false);
  assert.equal(validateFullName("12345").ok, false);
  assert.equal(validateFullName("").ok, false);
  assert.equal(validateFullName("x".repeat(121)).ok, false);
});

test("email normalisation + shape", () => {
  assert.deepEqual(validateEmail("  User@Example.COM "),
    { ok: true, value: "user@example.com", error: "" });
  for (const bad of ["", "no-at-sign", "a@b", "a b@c.com", "@x.com", "a@.com"])
    assert.equal(validateEmail(bad).ok, false, bad);
});

test("phone is optional but must look like a phone when given", () => {
  assert.equal(validatePhone("").ok, true);
  assert.equal(validatePhone("0300 1234567").ok, true);
  assert.equal(validatePhone("+92-300-1234567").ok, true);
  assert.equal(validatePhone("123").ok, false);
  assert.equal(validatePhone("call-me").ok, false);
});

test("OTP code shape: exactly 6 digits", () => {
  assert.equal(isOtpCode("123456"), true);
  assert.equal(isOtpCode(" 123456 "), true);
  for (const bad of ["12345", "1234567", "abcdef", "", 123456])
    assert.equal(isOtpCode(bad), false, String(bad));
});

test("OTP resend cooldown is 60 seconds", () => {
  const sent = 1_000_000;
  assert.equal(OTP_RESEND_COOLDOWN_MS, 60_000);
  assert.equal(otpCooldownRemainingMs(sent, sent), 60_000);
  assert.equal(otpCooldownRemainingMs(sent, sent + 30_000), 30_000);
  assert.equal(otpCooldownRemainingMs(sent, sent + 60_000), 0);
  assert.equal(otpCooldownRemainingMs(sent, sent + 999_999), 0);
  assert.equal(otpCooldownRemainingMs(0, sent), 0);
  assert.equal(canResendOtp(sent, sent + 59_999), false);
  assert.equal(canResendOtp(sent, sent + 60_000), true);
});

test("OTP attempts lock after the maximum", () => {
  assert.equal(OTP_MAX_ATTEMPTS, 5);
  assert.equal(otpAttemptsLeft(0), 5);
  assert.equal(otpAttemptsLeft(4), 1);
  assert.equal(otpAttemptsLeft(5), 0);
  assert.equal(otpAttemptsLeft(99), 0);
  assert.equal(isOtpLocked(4), false);
  assert.equal(isOtpLocked(5), true);
});

test("login throttle: free tries, then growing capped pause", () => {
  assert.equal(loginThrottleDelayMs(0), 0);
  assert.equal(loginThrottleDelayMs(2), 0);
  assert.equal(loginThrottleDelayMs(3), 5_000);
  assert.equal(loginThrottleDelayMs(4), 10_000);
  assert.equal(loginThrottleDelayMs(5), 20_000);
  assert.equal(loginThrottleDelayMs(50), 60_000);
});

test("duplicate signup detection (empty identities)", () => {
  assert.equal(isDuplicateSignupUser({ id: "x", identities: [] }), true);
  assert.equal(isDuplicateSignupUser({ id: "x", identities: [{ id: "y" }] }), false);
  assert.equal(isDuplicateSignupUser(null), false);
  assert.equal(isDuplicateSignupUser({ id: "x" }), false);
});

test("initials from name or email", () => {
  assert.equal(initials("Muhammad Saif"), "MS");
  assert.equal(initials("Ayesha"), "A");
  assert.equal(initials("", "saif.memon@example.com"), "SM");
  assert.equal(initials("", ""), "?");
  assert.equal(initials(null, null), "?");
});

test("safeNextPath blocks open redirects", () => {
  assert.equal(safeNextPath("/vendor"), "/vendor");
  assert.equal(safeNextPath("/admin/users?page=2"), "/admin/users?page=2");
  assert.equal(safeNextPath("https://evil.example"), "/dashboard");
  assert.equal(safeNextPath("//evil.example"), "/dashboard");
  assert.equal(safeNextPath("/\\evil.example"), "/dashboard");
  assert.equal(safeNextPath(null), "/dashboard");
  assert.equal(safeNextPath("", "/login"), "/login");
});

test("paginate: 20 per page, clamped page numbers", () => {
  const items = Array.from({ length: 45 }, (_, i) => i + 1);
  const p1 = paginate(items, 1);
  assert.equal(p1.rows.length, 20);
  assert.equal(p1.totalPages, 3);
  assert.deepEqual(paginate(items, 3).rows, [41, 42, 43, 44, 45]);
  assert.equal(paginate(items, 99).page, 3);
  assert.equal(paginate(items, 0).page, 1);
  assert.deepEqual(paginate([], 1), { rows: [], page: 1, pageSize: 20, totalPages: 1, total: 0 });
});
