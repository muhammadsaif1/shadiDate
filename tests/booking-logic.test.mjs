import { test } from "node:test";
import assert from "node:assert/strict";
import { canBookDate, isDateLocked, tokenAmountPkr, commissionPkr, slugify } from "../src/lib/booking-logic.ts";

const TODAY = "2026-12-30";
const bookings = [
  { vendorId: "v1", eventDate: "2027-02-14", status: "token_paid" },
  { vendorId: "v1", eventDate: "2027-02-15", status: "enquiry" },
  { vendorId: "v1", eventDate: "2027-02-16", status: "cancelled" },
  { vendorId: "v2", eventDate: "2027-02-14", status: "confirmed" },
];

test("token_paid/confirmed lock the date; enquiry/cancelled do not", () => {
  assert.equal(isDateLocked(bookings, "v1", "2027-02-14"), true);
  assert.equal(isDateLocked(bookings, "v1", "2027-02-15"), false);
  assert.equal(isDateLocked(bookings, "v1", "2027-02-16"), false);
  assert.equal(isDateLocked(bookings, "v1", "2027-02-17"), false);
});

test("double-booking prevented for same vendor+date only", () => {
  const base = { blockedDates: [], bookings, today: TODAY };
  assert.equal(canBookDate({ ...base, vendorId: "v1", eventDate: "2027-02-14" }).ok, false);
  assert.equal(canBookDate({ ...base, vendorId: "v3", eventDate: "2027-02-14" }).ok, true);
  assert.equal(canBookDate({ ...base, vendorId: "v1", eventDate: "2027-02-15" }).ok, true);
});

test("blocked dates and past dates cannot be booked", () => {
  assert.equal(canBookDate({ vendorId: "v1", eventDate: "2027-03-01", blockedDates: ["2027-03-01"], bookings, today: TODAY }).ok, false);
  assert.equal(canBookDate({ vendorId: "v1", eventDate: "2026-12-29", blockedDates: [], bookings, today: TODAY }).ok, false);
  assert.equal(canBookDate({ vendorId: "v1", eventDate: "14/02/2027", blockedDates: [], bookings, today: TODAY }).ok, false);
  assert.equal(canBookDate({ vendorId: "v1", eventDate: TODAY, blockedDates: [], bookings, today: TODAY }).ok, true);
});

test("token is 20% and commission respects rate cap", () => {
  assert.equal(tokenAmountPkr(80000), 16000);
  assert.equal(tokenAmountPkr(300000), 60000);
  assert.equal(tokenAmountPkr(0), 0);
  assert.equal(commissionPkr(300000, 0.05), 15000);
  assert.equal(commissionPkr(80000, 0.1), 8000);
  assert.equal(commissionPkr(100000, 0.9), 50000); // capped at 50%
});

test("slugify vendor names", () => {
  assert.equal(slugify("Royal Marquee Hyderabad!"), "royal-marquee-hyderabad");
  assert.equal(slugify("  Lens & Light  "), "lens-light");
  assert.equal(slugify("!!!"), "vendor");
});
