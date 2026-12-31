import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PAYMENT_STATUSES, canTransitionPayment, isTerminalPayment,
  canTransitionPremium, normalizeTxnReference, validateTxnReference,
  paymentExpiresAt, isPaymentExpired, shouldDeleteScreenshot,
  isSelfBooking, selfBookingGuard, canAdminVerify, amountMatches,
} from "../src/lib/bank-logic.mjs";

test("payment status transitions: only pending can be decided", () => {
  for (const to of ["verified", "rejected", "cancelled", "expired"])
    assert.equal(canTransitionPayment("pending", to), true, `pending->${to}`);
  for (const from of ["verified", "rejected", "cancelled", "expired"]) {
    assert.equal(isTerminalPayment(from), true);
    for (const to of PAYMENT_STATUSES)
      if (to !== from) assert.equal(canTransitionPayment(from, to), false, `${from}->${to}`);
  }
  assert.equal(canTransitionPayment("pending", "pending"), true);
  assert.equal(canTransitionPayment("bogus", "verified"), false);
  assert.equal(canTransitionPayment("pending", "bogus"), false);
  assert.equal(isTerminalPayment("pending"), false);
});

test("premium request transitions mirror payment lifecycle", () => {
  assert.equal(canTransitionPremium("pending", "approved"), true);
  assert.equal(canTransitionPremium("pending", "rejected"), true);
  assert.equal(canTransitionPremium("approved", "pending"), false);
  assert.equal(canTransitionPremium("rejected", "approved"), false);
});

test("transaction reference validation + normalisation for duplicates", () => {
  assert.deepEqual(validateTxnReference(" TID-123456 "),
    { ok: true, value: "TID-123456" });
  assert.equal(validateTxnReference("ab").reason, "required");
  assert.equal(validateTxnReference("").reason, "required");
  assert.equal(validateTxnReference("x".repeat(81)).reason, "too_long");
  assert.equal(validateTxnReference("<script>").reason, "format");
  assert.equal(normalizeTxnReference(" tid-123 456 "), "TID123456");
  assert.equal(normalizeTxnReference("TID123456"),
    normalizeTxnReference("tid-123-456"));
});

test("pending payment + screenshot expiry drives cleanup", () => {
  const created = "2026-12-31T10:00:00.000Z";
  assert.equal(paymentExpiresAt(created), "2027-01-14T10:00:00.000Z");
  assert.equal(paymentExpiresAt("not-a-date"), null);
  const pending = { status: "pending", created_at: created,
    screenshot_path: "u1/a.jpg", screenshot_expires_at: paymentExpiresAt(created) };
  assert.equal(isPaymentExpired(pending, "2027-01-14T09:59:59.000Z"), false);
  assert.equal(isPaymentExpired(pending, "2027-01-14T10:00:00.000Z"), true);
  assert.equal(isPaymentExpired({ ...pending, status: "verified" },
    "2027-02-01T00:00:00.000Z"), false);
  // Screenshot deleted on decision immediately, or at expiry while pending.
  assert.equal(shouldDeleteScreenshot({ ...pending, status: "verified" }, created), true);
  assert.equal(shouldDeleteScreenshot({ ...pending, status: "rejected" }, created), true);
  assert.equal(shouldDeleteScreenshot(pending, created), false);
  assert.equal(shouldDeleteScreenshot(pending, "2027-01-15T00:00:00.000Z"), true);
  assert.equal(shouldDeleteScreenshot({ status: "verified", screenshot_path: null }, created), false);
});

test("self-booking guard blocks vendor owner booking own vendor", () => {
  assert.equal(isSelfBooking("user-1", "user-1"), true);
  assert.equal(isSelfBooking("user-1", "user-2"), false);
  assert.equal(isSelfBooking(null, "user-1"), false);
  assert.equal(isSelfBooking("user-1", null), false);
  assert.deepEqual(selfBookingGuard("user-1", "user-1"),
    { ok: false, reason: "self_booking" });
  assert.deepEqual(selfBookingGuard("user-1", "user-2"), { ok: true });
});

test("admin can never verify own payment or payment to own vendor", () => {
  assert.deepEqual(canAdminVerify({ adminId: "a", payerId: "b", payeeOwnerId: "c" }),
    { ok: true });
  assert.equal(canAdminVerify({ adminId: "a", payerId: "a" }).reason,
    "self_verification");
  assert.equal(canAdminVerify({ adminId: "a", payerId: "b", payeeOwnerId: "a" }).reason,
    "self_verification");
  assert.equal(canAdminVerify({}).reason, "not_admin");
});

test("claimed amount must equal server-derived expected amount", () => {
  assert.equal(amountMatches(3000, 3000), true);
  assert.equal(amountMatches(2999, 3000), false);
  assert.equal(amountMatches(3001, 3000), false);
  assert.equal(amountMatches("3000", 3000), true);
  assert.equal(amountMatches(0, 0), false);
  assert.equal(amountMatches(null, 3000), false);
});
