import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeIban, validatePkIban, isValidPkIban, formatIban, maskIban,
  normalizeAccountNumber, validateAccountNumber, maskAccountNumber, last4,
  pickDestinationAccount, isMissingTableError,
} from "../src/lib/bank-logic.mjs";

// Well-known documentation example IBAN (not a real person's account).
const VALID_PK_IBAN = "PK36SCBL0000001123456702";

test("valid PK IBAN passes incl. mod-97 checksum, spaces/dashes tolerated", () => {
  assert.deepEqual(validatePkIban(VALID_PK_IBAN), { ok: true, iban: VALID_PK_IBAN });
  assert.equal(isValidPkIban("PK36 SCBL 0000 0011 2345 6702"), true);
  assert.equal(isValidPkIban("pk36-scbl-0000-0011-2345-6702"), true);
  assert.equal(normalizeIban(" pk36 scbl "), "PK36SCBL");
});

test("invalid PK IBANs fail with stable reasons", () => {
  // One digit changed -> checksum must fail.
  assert.equal(validatePkIban("PK36SCBL0000001123456703").reason, "checksum");
  assert.equal(validatePkIban("PK00SCBL0000001123456702").reason, "checksum");
  assert.equal(validatePkIban("GB29NWBK60161331926819").reason, "country");
  assert.equal(validatePkIban("PK36SCBL000000112345670").reason, "length");
  assert.equal(validatePkIban("PK36SCBL00000011234567022").reason, "length");
  assert.equal(validatePkIban("PK36SCB10000001123456702").reason, "format");
  assert.equal(validatePkIban("").reason, "required");
  assert.equal(validatePkIban(null).reason, "required");
  assert.equal(validatePkIban(12345).ok, false);
});

test("IBAN formatting and masking never reveal the full number", () => {
  assert.equal(formatIban(VALID_PK_IBAN), "PK36 SCBL 0000 0011 2345 6702");
  const masked = maskIban(VALID_PK_IBAN);
  assert.equal(masked, "PK•• SCBL •••• 6702");
  assert.ok(!masked.includes("112345"));
  assert.equal(maskIban(""), "PK•• •••• ••••");
});

test("plain account number validation and masking", () => {
  assert.deepEqual(validateAccountNumber("0123-4567 8901"),
    { ok: true, value: "012345678901" });
  assert.equal(validateAccountNumber("123").reason, "format");
  assert.equal(validateAccountNumber("").reason, "required");
  assert.equal(validateAccountNumber("x".repeat(25)).reason, "format");
  assert.equal(normalizeAccountNumber(" ab-12 "), "AB12");
  assert.equal(maskAccountNumber("012345678901"), "••••8901");
  assert.equal(maskAccountNumber("123"), "••••");
  assert.equal(last4("012345678901"), "8901");
});

test("destination pick prefers active default, skips inactive", () => {
  const accounts = [
    { id: "a", is_active: true, is_default: false },
    { id: "b", is_active: true, is_default: true },
    { id: "c", is_active: false, is_default: true },
  ];
  assert.equal(pickDestinationAccount(accounts).id, "b");
  assert.equal(pickDestinationAccount([accounts[0], accounts[2]]).id, "a");
  assert.equal(pickDestinationAccount([accounts[2]]), null);
  assert.equal(pickDestinationAccount([]), null);
  assert.equal(pickDestinationAccount(null), null);
});

test("missing-table detection for pre-0007 graceful failure", () => {
  assert.equal(isMissingTableError({ code: "42P01" }), true);
  assert.equal(isMissingTableError({ code: "PGRST205",
    message: "Could not find the table 'public.payment_submissions' in the schema cache" }), true);
  assert.equal(isMissingTableError({ message: 'relation "public.vendor_bank_accounts" does not exist' }), true);
  assert.equal(isMissingTableError({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isMissingTableError(null), false);
});
