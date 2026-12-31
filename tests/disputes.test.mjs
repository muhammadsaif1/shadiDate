import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DISPUTE_STATUSES, LIVE_DISPUTE_STATUSES, TERMINAL_DISPUTE_STATUSES,
  normalizeDisputeStatus, isLiveDispute, isTerminalDispute, awaitingParty,
  canTransitionDispute, allowedNextStatuses, requiresResolution,
  bookingDisputeProjection, disputeEligibility, isDisputePartyIds,
  canViewDispute, canReplyToDispute, disputeRole, statusAfterReply,
  validateAdminDisputeUpdate, adminStatusFilter, escapeIlike,
  isMissingDisputeSetupError, isDisputeStatusConstraintError,
} from "../src/lib/dispute-logic.mjs";

test("status model: 7 statuses, live/terminal partition, legacy tolerant", () => {
  assert.deepEqual(DISPUTE_STATUSES, ["open", "under_review", "awaiting_user",
    "awaiting_vendor", "resolved", "rejected", "closed"]);
  for (const s of DISPUTE_STATUSES)
    assert.notEqual(isLiveDispute(s), isTerminalDispute(s), s);
  assert.equal(LIVE_DISPUTE_STATUSES.length + TERMINAL_DISPUTE_STATUSES.length, 7);
  // Legacy 0006 values read back unchanged; aliases + junk normalise safely.
  for (const s of ["open", "under_review", "resolved", "rejected"])
    assert.equal(normalizeDisputeStatus(s), s);
  assert.equal(normalizeDisputeStatus("awaiting_customer"), "awaiting_user");
  assert.equal(normalizeDisputeStatus(" Pending "), "open");
  assert.equal(normalizeDisputeStatus("bogus"), "open"); // never silently finished
  assert.equal(normalizeDisputeStatus(null), "open");
  assert.equal(awaitingParty("awaiting_user"), "user");
  assert.equal(awaitingParty("awaiting_vendor"), "vendor");
  assert.equal(awaitingParty("open"), null);
});

test("transitions: live anywhere, terminal only to closed, closed final", () => {
  for (const from of LIVE_DISPUTE_STATUSES)
    for (const to of DISPUTE_STATUSES)
      assert.equal(canTransitionDispute(from, to), true, `${from}->${to}`);
  assert.equal(canTransitionDispute("resolved", "closed"), true);
  assert.equal(canTransitionDispute("rejected", "closed"), true);
  assert.equal(canTransitionDispute("resolved", "open"), false);
  assert.equal(canTransitionDispute("rejected", "under_review"), false);
  assert.equal(canTransitionDispute("closed", "open"), false);
  assert.equal(canTransitionDispute("closed", "closed"), true); // response-only
  assert.equal(canTransitionDispute("open", "bogus"), false);
  assert.deepEqual(allowedNextStatuses("closed"), ["closed"]);
  assert.ok(allowedNextStatuses("awaiting_vendor").includes("resolved"));
  for (const s of TERMINAL_DISPUTE_STATUSES) assert.equal(requiresResolution(s), true);
  for (const s of LIVE_DISPUTE_STATUSES) assert.equal(requiresResolution(s), false);
});

test("booking projection keeps awaiting_* open on bookings.dispute_status", () => {
  assert.equal(bookingDisputeProjection("open"), "open");
  assert.equal(bookingDisputeProjection("awaiting_user"), "open");
  assert.equal(bookingDisputeProjection("awaiting_vendor"), "open");
  assert.equal(bookingDisputeProjection("resolved"), "resolved");
  assert.equal(bookingDisputeProjection("rejected"), "none");
  assert.equal(bookingDisputeProjection("closed"), "none");
});

const base = { customerId: "cust", vendorOwnerId: "vend" };
test("eligibility: party + paid/committed booking + no live dispute", () => {
  for (const bookingStatus of ["token_paid", "confirmed", "completed", "cancelled", "refunded"])
    assert.equal(disputeEligibility({ ...base, bookingStatus, userId: "cust" }).ok, true, bookingStatus);
  for (const bookingStatus of ["enquiry", "token_pending", undefined])
    assert.equal(disputeEligibility({ ...base, bookingStatus, userId: "cust" }).code,
      "booking_not_eligible", String(bookingStatus));
  assert.equal(disputeEligibility({ ...base, bookingStatus: "confirmed", userId: "stranger" }).code, "not_party");
  assert.equal(disputeEligibility({ ...base, bookingStatus: "confirmed", userId: null }).code, "not_party");
  assert.equal(disputeEligibility({ ...base, bookingStatus: "confirmed", userId: "cust", hasLiveDispute: true }).code, "already_open");
  assert.equal(disputeEligibility({ ...base, bookingStatus: "confirmed", userId: "vend" }).role, "vendor");
  assert.equal(disputeEligibility({ ...base, bookingStatus: "confirmed", userId: "cust" }).role, "customer");
});

test("authorization: parties + admin only; replies only while live", () => {
  const ids = { openedBy: "cust", customerId: "cust", vendorOwnerId: "vend" };
  assert.equal(isDisputePartyIds(ids, "vend"), true);
  assert.equal(isDisputePartyIds(ids, "stranger"), false);
  assert.equal(canViewDispute(ids, "stranger", false), false);
  assert.equal(canViewDispute(ids, "stranger", true), true);
  assert.equal(canReplyToDispute("awaiting_user", ids, "cust", false), true);
  assert.equal(canReplyToDispute("resolved", ids, "cust", false), false);
  assert.equal(canReplyToDispute("open", ids, "stranger", false), false);
  assert.equal(disputeRole(ids, "vend", false), "vendor");
  assert.equal(disputeRole(ids, "cust", false), "customer");
  assert.equal(disputeRole(ids, "anyone", true), "admin");
  assert.equal(disputeRole(ids, "stranger", false), null);
});

test("awaited party reply returns dispute to under_review", () => {
  assert.equal(statusAfterReply("awaiting_user", "customer"), "under_review");
  assert.equal(statusAfterReply("awaiting_user", "opener"), "under_review");
  assert.equal(statusAfterReply("awaiting_vendor", "vendor"), "under_review");
  assert.equal(statusAfterReply("awaiting_user", "vendor"), "awaiting_user");
  assert.equal(statusAfterReply("awaiting_vendor", "customer"), "awaiting_vendor");
  assert.equal(statusAfterReply("awaiting_user", "admin"), "awaiting_user");
  assert.equal(statusAfterReply("open", "customer"), "open");
});

test("admin update validation: transition, resolution, request-info text", () => {
  assert.equal(validateAdminDisputeUpdate({ from: "open", to: "resolved" }).code, "resolution_required");
  assert.equal(validateAdminDisputeUpdate({ from: "open", to: "resolved", resolution: "Refund paid" }).ok, true);
  assert.equal(validateAdminDisputeUpdate({ from: "open", to: "rejected", existingResolution: "old" }).ok, true);
  assert.equal(validateAdminDisputeUpdate({ from: "open", to: "awaiting_user" }).code, "response_required");
  assert.equal(validateAdminDisputeUpdate({ from: "open", to: "awaiting_vendor", adminResponse: "Send hall photos" }).ok, true);
  assert.equal(validateAdminDisputeUpdate({ from: "closed", to: "open" }).code, "invalid_transition");
  assert.equal(validateAdminDisputeUpdate({ from: "open", to: "under_review" }).ok, true);
});

test("admin filter + ilike escaping", () => {
  assert.deepEqual(adminStatusFilter("live").statuses, LIVE_DISPUTE_STATUSES);
  assert.deepEqual(adminStatusFilter("open").statuses, ["open"]);
  assert.deepEqual(adminStatusFilter(undefined).statuses, LIVE_DISPUTE_STATUSES);
  assert.equal(adminStatusFilter("all").kind, "all");
  assert.deepEqual(adminStatusFilter("awaiting_user").statuses, ["awaiting_user"]);
  assert.deepEqual(adminStatusFilter("junk").statuses, LIVE_DISPUTE_STATUSES);
  assert.equal(escapeIlike("50%_off\\"), "50\\%\\_off\\\\");
});

test("missing-setup detection is narrow (migration 0006 not run)", () => {
  assert.equal(isMissingDisputeSetupError({ code: "42P01", message: 'relation "public.disputes" does not exist' }), true);
  assert.equal(isMissingDisputeSetupError({ code: "PGRST205", message: "Could not find the table 'public.disputes' in the schema cache" }), true);
  assert.equal(isMissingDisputeSetupError({ code: "42703", message: "column disputes.status does not exist" }), true);
  assert.equal(isMissingDisputeSetupError({ message: "Bucket not found" }), true);
  // Auth/RLS and generic failures must NOT be masked as setup-missing.
  assert.equal(isMissingDisputeSetupError({ code: "42501", message: "permission denied" }), false);
  assert.equal(isMissingDisputeSetupError({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isMissingDisputeSetupError(null), false);
  // Phase 6 status before 0007 widens the 0006 check constraint.
  assert.equal(isDisputeStatusConstraintError({ code: "23514", message: 'violates check constraint "disputes_status_check"' }), true);
  assert.equal(isDisputeStatusConstraintError({ code: "23514", message: "bookings total check" }), false);
});
