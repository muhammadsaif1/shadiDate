import { test } from "node:test";
import assert from "node:assert/strict";
import { getInitials } from "../src/components/avatar-logic.mjs";

test("first + last initials", () => {
  assert.equal(getInitials("Muhammad Saif"), "MS");
  assert.equal(getInitials("Muhammad Saif Memon"), "MM");
  assert.equal(getInitials("Ayesha"), "A");
  assert.equal(getInitials("  ayesha   khan  "), "AK");
  assert.equal(getInitials("muhammad saif"), "MS");
});

test("safe parsing: punctuation, emoji, Urdu, empty", () => {
  assert.equal(getInitials(""), "?");
  assert.equal(getInitials(null), "?");
  assert.equal(getInitials(undefined, undefined), "?");
  assert.equal(getInitials("- -"), "?");
  assert.equal(getInitials("محمد سیف"), "مس");
  assert.equal(getInitials("🌸 Ayesha Khan"), "AK");
  // surrogate-pair first letter must not break into half a character
  assert.equal(getInitials("𝔘sman Ali"), "𝔘A");
});

test("email fallback when no name", () => {
  assert.equal(getInitials("", "saif.memon@example.com"), "SM");
  assert.equal(getInitials("", "saif@example.com"), "S");
  assert.equal(getInitials(null, "a_b-c@example.com"), "AC");
  assert.equal(getInitials("Real Name", "other@example.com"), "RN");
});
