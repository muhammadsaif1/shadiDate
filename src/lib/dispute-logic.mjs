/**
 * Phase 6 dispute lifecycle — pure ESM so node:test imports the REAL code.
 * No imports, no secrets, no PII. Shared by dispute API routes + UI.
 *
 * Status model (7): open, under_review, awaiting_user, awaiting_vendor,
 * resolved, rejected, closed.
 * Migration 0006's DB check constraint only allows the first two +
 * resolved/rejected; awaiting_* and closed need the 0007 constraint swap
 * (reported to the coordinator — migrations are Stream B's). Everything
 * here is tolerant of both: legacy rows read fine, and when the DB still
 * rejects a new status the API maps that check-violation to a clear
 * "setup incomplete" response instead of a generic 500.
 */
export const DISPUTE_STATUSES = [
  "open", "under_review", "awaiting_user", "awaiting_vendor",
  "resolved", "rejected", "closed",
];
/** Statuses migration 0006's check constraint already accepts. */
export const LEGACY_DB_STATUSES = ["open", "under_review", "resolved", "rejected"];
/** Live = still being worked; parties may reply / attach evidence. */
export const LIVE_DISPUTE_STATUSES = [
  "open", "under_review", "awaiting_user", "awaiting_vendor",
];
export const TERMINAL_DISPUTE_STATUSES = ["resolved", "rejected", "closed"];

const STATUS_ALIASES = {
  pending: "open",
  new: "open",
  in_review: "under_review",
  reviewing: "under_review",
  awaiting_customer: "awaiting_user",
  awaiting_reply_user: "awaiting_user",
  awaiting_reply_vendor: "awaiting_vendor",
  done: "closed",
  cancelled: "closed",
  canceled: "closed",
};

/** Map any stored/legacy status onto the 7-status model. Unknown -> open
 *  (safest: a live dispute is never silently treated as finished). */
export function normalizeDisputeStatus(status) {
  if (typeof status !== "string") return "open";
  const s = status.trim().toLowerCase();
  if (DISPUTE_STATUSES.includes(s)) return s;
  return STATUS_ALIASES[s] ?? "open";
}
export function isLiveDispute(status) {
  return LIVE_DISPUTE_STATUSES.includes(normalizeDisputeStatus(status));
}
export function isTerminalDispute(status) {
  return TERMINAL_DISPUTE_STATUSES.includes(normalizeDisputeStatus(status));
}
/** Which party admin is waiting on, if any. */
export function awaitingParty(status) {
  const s = normalizeDisputeStatus(status);
  if (s === "awaiting_user") return "user";
  if (s === "awaiting_vendor") return "vendor";
  return null;
}

/**
 * Transitions: a live dispute may move to any other live status or be
 * finished (resolved/rejected/closed). resolved/rejected may still be
 * closed (admin housekeeping). closed is final. Same-status is allowed
 * (admin response-only update). Everything else is rejected.
 */
export function canTransitionDispute(fromRaw, toRaw) {
  const from = normalizeDisputeStatus(fromRaw);
  const to = typeof toRaw === "string" ? toRaw.trim().toLowerCase() : "";
  if (!DISPUTE_STATUSES.includes(to)) return false;
  if (from === to) return true;
  if (isLiveDispute(from)) return true; // any live/terminal target
  if ((from === "resolved" || from === "rejected") && to === "closed") return true;
  return false;
}
/** Statuses an admin may pick next from `from` (for the UI select). */
export function allowedNextStatuses(fromRaw) {
  return DISPUTE_STATUSES.filter((s) => canTransitionDispute(fromRaw, s));
}
/** Finishing a dispute needs a written outcome the parties can read. */
export function requiresResolution(status) {
  return TERMINAL_DISPUTE_STATUSES.includes(normalizeDisputeStatus(status));
}

/**
 * bookings.dispute_status (migration 0004) only allows none/open/resolved,
 * so the dispute status is projected onto it for legacy readers
 * (dashboard chip, admin analytics). awaiting_* is still open; a
 * rejected/closed dispute frees the booking so a new one can be opened.
 */
export function bookingDisputeProjection(status) {
  const s = normalizeDisputeStatus(status);
  if (s === "resolved") return "resolved";
  if (isLiveDispute(s)) return "open";
  return "none";
}

/** Booking states where money/commitment exists, so a dispute makes sense.
 *  enquiry/token_pending = nothing paid yet, nothing to dispute. */
export const DISPUTABLE_BOOKING_STATUSES = [
  "token_paid", "confirmed", "completed", "cancelled", "refunded",
];
/**
 * May `userId` open a dispute on this booking?
 * input: { bookingStatus, customerId, vendorOwnerId, userId, hasLiveDispute }
 * returns { ok:true, role:'customer'|'vendor' } | { ok:false, code }
 * code: not_party | booking_not_eligible | already_open
 */
export function disputeEligibility(input = {}) {
  const { bookingStatus, customerId, vendorOwnerId, userId, hasLiveDispute } = input;
  if (!userId || (userId !== customerId && userId !== vendorOwnerId))
    return { ok: false, code: "not_party" };
  if (!DISPUTABLE_BOOKING_STATUSES.includes(bookingStatus))
    return { ok: false, code: "booking_not_eligible" };
  if (hasLiveDispute) return { ok: false, code: "already_open" };
  return { ok: true, role: userId === vendorOwnerId ? "vendor" : "customer" };
}

/** Party check shared by detail/messages/evidence (admin handled apart). */
export function isDisputePartyIds(ids = {}, userId) {
  if (!userId) return false;
  return ids.openedBy === userId
    || ids.customerId === userId
    || ids.vendorOwnerId === userId;
}
export function canViewDispute(ids, userId, isAdmin) {
  return Boolean(isAdmin) || isDisputePartyIds(ids, userId);
}
/** Replies/evidence: parties + admin, only while the dispute is live. */
export function canReplyToDispute(status, ids, userId, isAdmin) {
  return isLiveDispute(status) && canViewDispute(ids, userId, isAdmin);
}
/** 'admin' | 'vendor' | 'customer' | 'opener' | null — for UI + routing. */
export function disputeRole(ids = {}, userId, isAdmin) {
  if (isAdmin) return "admin";
  if (!userId) return null;
  if (ids.vendorOwnerId === userId) return "vendor";
  if (ids.customerId === userId) return "customer";
  if (ids.openedBy === userId) return "opener";
  return null;
}
/**
 * When the awaited party replies, the ball goes back to admin:
 * awaiting_user + customer/opener reply -> under_review;
 * awaiting_vendor + vendor reply -> under_review. Admin replies and
 * replies from the non-awaited party leave the status unchanged.
 */
export function statusAfterReply(status, role) {
  const s = normalizeDisputeStatus(status);
  if (s === "awaiting_user" && (role === "customer" || role === "opener"))
    return "under_review";
  if (s === "awaiting_vendor" && role === "vendor") return "under_review";
  return s;
}

/**
 * Validate an admin update before touching the DB.
 * input: { from, to, adminResponse, resolution, existingResolution }
 * -> { ok:true, to } | { ok:false, code }
 * code: invalid_transition | resolution_required | response_required
 * (asking a party for info without saying what info is useless, so
 * awaiting_* requires the admin response text.)
 */
export function validateAdminDisputeUpdate(input = {}) {
  const to = typeof input.to === "string" ? input.to.trim().toLowerCase() : "";
  if (!canTransitionDispute(input.from, to))
    return { ok: false, code: "invalid_transition" };
  const resolution = (input.resolution ?? "").trim()
    || (input.existingResolution ?? "").trim();
  if (requiresResolution(to) && !resolution)
    return { ok: false, code: "resolution_required" };
  if (awaitingParty(to) && !(input.adminResponse ?? "").trim())
    return { ok: false, code: "response_required" };
  return { ok: true, to };
}

/**
 * Admin queue filter param -> DB statuses to match.
 * 'live' (default) = all live; 'open' = exactly open; 'all' = no filter; a real status =
 * itself; anything else falls back to live (never an empty surprise).
 */
export function adminStatusFilter(param) {
  const p = typeof param === "string" ? param.trim().toLowerCase() : "";
  if (p === "all") return { kind: "all", statuses: [...DISPUTE_STATUSES] };
  if (p === "live" || p === "")
    return { kind: "live", statuses: [...LIVE_DISPUTE_STATUSES] };
  if (DISPUTE_STATUSES.includes(p)) return { kind: "eq", statuses: [p] };
  return { kind: "live", statuses: [...LIVE_DISPUTE_STATUSES] };
}

/** Escape a user search term for PostgREST ilike (%, _ and \ are wildcards). */
export function escapeIlike(term) {
  return String(term ?? "").replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Is this Supabase/Postgres error "the dispute tables/bucket/columns are
 * not there yet" (migration 0006 not run) rather than a real failure?
 * Covers: 42P01 undefined_table, 42703 undefined_column, PGRST205 table
 * not in schema cache, PGRST204 column not in schema cache, storage
 * "Bucket not found". Deliberately narrow — auth/RLS errors (42501,
 * PGRST301) are NOT setup-missing and must not be masked as such.
 */
export function isMissingDisputeSetupError(error) {
  if (!error) return false;
  const code = String(error.code ?? "");
  if (["42P01", "42703", "PGRST205", "PGRST204"].includes(code)) return true;
  const msg = `${error.message ?? ""} ${error.details ?? ""}`.toLowerCase();
  return /relation .* does not exist/.test(msg)
    || msg.includes("could not find the table")
    || msg.includes("could not find the '")
    || msg.includes("bucket not found")
    || (msg.includes("schema cache") && msg.includes("dispute"));
}
/**
 * Check-constraint violation (23514) on disputes.status = the row tried a
 * Phase 6 status (awaiting/closed) before migration 0007 widened the
 * 0006 constraint. Same user-facing family: setup incomplete.
 */
export function isDisputeStatusConstraintError(error) {
  if (!error || String(error.code ?? "") !== "23514") return false;
  const msg = `${error.message ?? ""} ${error.details ?? ""}`.toLowerCase();
  return msg.includes("disputes") && msg.includes("status");
}
