import { test } from "node:test";
import assert from "node:assert/strict";
import {
  toAsciiDigits, normalizeCnic, isValidCnicFormat, formatCnic,
  parseCnicFromText, parseDateFlexible, findDatesInText, ageOn,
  validateCnicFields, extractNicFromOcrText, normalizeVisionJson,
} from "../src/lib/cnic-parse.ts";

const NOW = new Date("2026-12-30T00:00:00Z");

test("Urdu digits convert to ASCII", () => {
  assert.equal(toAsciiDigits("۳۵۲۰۲"), "35202");
  assert.equal(normalizeCnic("۳۵۲۰۲-۱۲۳۴۵۶۷-۱"), "3520212345671");
});

test("CNIC format validation", () => {
  assert.equal(isValidCnicFormat("35202-1234567-1"), true);
  assert.equal(isValidCnicFormat("3520212345671"), true);
  assert.equal(isValidCnicFormat("35202-123456-1"), false);
  assert.equal(isValidCnicFormat(""), false);
  assert.equal(formatCnic("3520212345671"), "35202-1234567-1");
});

test("parse CNIC from OCR text (dashed, spaced, plain, Urdu digits)", () => {
  assert.equal(parseCnicFromText("Identity Number 35202-1234567-1"), "3520212345671");
  assert.equal(parseCnicFromText("35202 1234567 1"), "3520212345671");
  assert.equal(parseCnicFromText("CNIC: 3520212345671"), "3520212345671");
  assert.equal(parseCnicFromText("شناختی نمبر ۳۵۲۰۲-۱۲۳۴۵۶۷-۱"), "3520212345671");
  assert.equal(parseCnicFromText("no number here 12345"), "");
});

test("flexible date parsing (CNIC prints DD/MM/YYYY)", () => {
  assert.equal(parseDateFlexible("12/03/1990"), "1990-03-12");
  assert.equal(parseDateFlexible("1990-03-12"), "1990-03-12");
  assert.equal(parseDateFlexible("12-03-1990"), "1990-03-12");
  assert.equal(parseDateFlexible("12 Mar 1990"), "1990-03-12");
  assert.equal(parseDateFlexible("Mar 12, 1990"), "1990-03-12");
  assert.equal(parseDateFlexible("۳۱/۱۲/۲۰۳۰"), "2030-12-31");
  assert.equal(parseDateFlexible("31/02/1990"), ""); // impossible date rejected
  assert.equal(parseDateFlexible("garbage"), "");
});

test("find dates in text, de-duplicated", () => {
  const dates = findDatesInText("DOB 12/03/1990 Issue 01/01/2020 Expiry 01/01/2030 again 12/03/1990");
  assert.deepEqual(dates, ["1990-03-12", "2020-01-01", "2030-01-01"]);
});

test("age calculation respects birthday boundary", () => {
  assert.equal(ageOn("2008-12-30", NOW), 18);
  assert.equal(ageOn("2008-12-31", NOW), 17);
  assert.equal(ageOn("1990-03-12", NOW), 36);
});

test("CNIC rule validation: 18+, not expired, 13 digits", () => {
  assert.deepEqual(
    validateCnicFields({ cnicNumber: "3520212345671", dateOfBirth: "1990-03-12", expiryDate: "2030-01-01" }, NOW),
    [],
  );
  assert.ok(validateCnicFields({ cnicNumber: "123", dateOfBirth: "1990-03-12", expiryDate: "2030-01-01" }, NOW).length > 0);
  assert.ok(validateCnicFields({ cnicNumber: "3520212345671", dateOfBirth: "2015-01-01", expiryDate: "2030-01-01" }, NOW)
    .some((e) => e.includes("18")));
  assert.ok(validateCnicFields({ cnicNumber: "3520212345671", dateOfBirth: "1990-03-12", expiryDate: "2020-01-01" }, NOW)
    .some((e) => e.includes("expired")));
});

const SAMPLE_OCR = [
  "Islamic Republic of Pakistan",
  "National Identity Card",
  "Name",
  "Muhammad Saif",
  "محمد سیف",
  "Father Name",
  "Abdul Example",
  "Gender M Country of Stay Pakistan",
  "Identity Number",
  "35202-1234567-1",
  "Date of Birth",
  "12/03/1990",
  "Date of Issue 01/01/2020",
  "Date of Expiry",
  "01/01/2030",
].join("\n");

test("extract fields from labelled OCR text with high confidence", () => {
  const r = extractNicFromOcrText(SAMPLE_OCR, NOW);
  assert.equal(r.fullName, "Muhammad Saif");
  assert.equal(r.nameUrdu, "محمد سیف");
  assert.equal(r.cnicNumber, "3520212345671");
  assert.equal(r.dateOfBirth, "1990-03-12");
  assert.equal(r.expiryDate, "2030-01-01");
  assert.equal(r.confidence, 1);
});

test("unlabelled OCR text falls back to heuristics with lower confidence", () => {
  const r = extractNicFromOcrText("35202-1234567-1\n12/03/1990\n01/01/2030", NOW);
  assert.equal(r.cnicNumber, "3520212345671");
  assert.equal(r.dateOfBirth, "1990-03-12");
  assert.equal(r.expiryDate, "2030-01-01");
  assert.ok(r.confidence < 0.92, "heuristic extraction must not auto-verify");
  assert.ok(r.warnings.includes("name_not_found"));
});

test("empty OCR text yields zero confidence (manual review)", () => {
  const r = extractNicFromOcrText("", NOW);
  assert.equal(r.confidence, 0);
  assert.equal(r.cnicNumber, "");
});

test("normalize AI vision JSON (snake_case, percent confidence, dashed CNIC)", () => {
  const r = normalizeVisionJson({
    full_name: "Muhammad Saif", cnic_number: "35202-1234567-1",
    date_of_birth: "12/03/1990", expiry_date: "01/01/2030", confidence: 96,
  }, NOW);
  assert.equal(r.fullName, "Muhammad Saif");
  assert.equal(r.cnicNumber, "3520212345671");
  assert.equal(r.dateOfBirth, "1990-03-12");
  assert.equal(r.confidence, 0.96);
});

test("normalize AI vision JSON caps confidence when fields are bad", () => {
  const r = normalizeVisionJson({ fullName: "", cnicNumber: "123", confidence: 0.99 }, NOW);
  assert.equal(r.cnicNumber, "");
  assert.ok(r.confidence <= 0.4);
  assert.deepEqual(normalizeVisionJson(null, NOW).confidence, 0);
  assert.deepEqual(normalizeVisionJson("junk", NOW).cnicNumber, "");
});
