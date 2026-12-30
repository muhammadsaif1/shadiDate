/**
 * Phase 5 pure logic — plain ESM so node:test imports the REAL code.
 * Chat messages, temporary-photo expiry, unread counts, dispute
 * categories/status transitions, upload magic-byte sniffing.
 * No imports, no secrets, no PII. Server routes and UI share these rules;
 * the DB checks in migration 0006 mirror the constants below.
 */
export const MAX_MESSAGE_LEN = 2000;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
export const PHOTO_TTL_HOURS = 24;
export const SIGNED_URL_SECONDS = 300; // 5 minutes, generated per request, never stored
export const DISPUTE_CATEGORIES = [
  "service_not_provided", "quality", "payment", "cancellation", "other",
];
export const DISPUTE_STATUSES = ["open", "under_review", "resolved", "rejected"];
export const OPEN_DISPUTE_STATUSES = ["open", "under_review"];

/** Trim + bound a chat/dispute message body. */
export function validateMessage(body, maxLen = MAX_MESSAGE_LEN) {
  if (typeof body !== "string") return { ok: false, error: "Message is required" };
  const clean = body.trim();
  if (!clean) return { ok: false, error: "Message cannot be empty" };
  if (clean.length > maxLen)
    return { ok: false, error: `Message must be ${maxLen} characters or less` };
  return { ok: true, body: clean };
}

/** Validate a new-dispute payload (subject/category/description). */
export function validateDisputeInput(input = {}) {
  const subject = typeof input.subject === "string" ? input.subject.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (subject.length < 3 || subject.length > 160)
    return { ok: false, error: "Subject must be 3–160 characters" };
  if (!DISPUTE_CATEGORIES.includes(input.category))
    return { ok: false, error: "Choose a valid dispute category" };
  if (description.length < 10 || description.length > 4000)
    return { ok: false, error: "Description must be 10–4000 characters" };
  return { ok: true, subject, category: input.category, description };
}

/** Expiry instant for a temporary chat photo uploaded at `nowIso`. */
export function photoExpiresAt(nowIso, ttlHours = PHOTO_TTL_HOURS) {
  const t = Date.parse(nowIso ?? new Date().toISOString());
  if (Number.isNaN(t)) return null;
  return new Date(t + ttlHours * 3_600_000).toISOString();
}

export function isPhotoExpired(message, nowIso) {
  if (!message?.temp_photo_path && !message?.tempPhotoPath) return false;
  const exp = message.expires_at ?? message.expiresAt;
  if (!exp) return false;
  const now = Date.parse(nowIso ?? new Date().toISOString());
  const t = Date.parse(exp);
  return !Number.isNaN(t) && !Number.isNaN(now) && now >= t;
}

/**
 * A stored temp photo must be deleted (and its path nulled) when it has
 * expired OR its conversation is closed — whichever comes first.
 * Note: this cannot recall screenshots/downloads already taken by a
 * participant; it only removes the server copy and future access.
 */
export function shouldDeletePhoto(message, conversationStatus, nowIso) {
  const path = message?.temp_photo_path ?? message?.tempPhotoPath;
  if (!path) return false;
  return conversationStatus === "closed" || isPhotoExpired(message, nowIso);
}

export function isParticipant(conversation, userId) {
  if (!conversation || !userId) return false;
  return conversation.customer_id === userId || conversation.vendor_owner_id === userId;
}

/** Unread = messages from the OTHER party with no read_at. */
export function unreadCount(messages, userId) {
  return (messages ?? []).filter(
    (m) => m.sender_id !== userId && !m.read_at).length;
}

/** Map conversationId -> unread count for a list of messages. */
export function unreadByConversation(messages, userId) {
  const counts = {};
  for (const m of messages ?? []) {
    if (m.sender_id === userId || m.read_at) continue;
    counts[m.conversation_id] = (counts[m.conversation_id] ?? 0) + 1;
  }
  return counts;
}

const TRANSITIONS = {
  open: ["under_review", "resolved", "rejected"],
  under_review: ["open", "resolved", "rejected"],
  resolved: [],
  rejected: [],
};
export function canTransitionDispute(from, to) {
  if (from === to) return DISPUTE_STATUSES.includes(from);
  return (TRANSITIONS[from] ?? []).includes(to);
}
export function isOpenDispute(status) {
  return OPEN_DISPUTE_STATUSES.includes(status);
}
/**
 * bookings.dispute_status only allows none/open/resolved (migration 0004),
 * so the disputes table status is projected onto it for legacy readers.
 * A rejected dispute frees the booking (none) so a new one can be opened.
 */
export function bookingDisputeStatus(disputeStatus) {
  if (disputeStatus === "resolved") return "resolved";
  if (isOpenDispute(disputeStatus)) return "open";
  return "none";
}

/**
 * Magic-byte sniffing — never trust the client-declared MIME type.
 * Accepts Uint8Array/Buffer/ArrayBuffer of at least the first bytes.
 * Returns { ext, contentType } or null.
 */
export function sniffImageType(bytes) {
  const b = toBytes(bytes);
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return { ext: "jpg", contentType: "image/jpeg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return { ext: "png", contentType: "image/png" };
  const riff = String.fromCharCode(b[0], b[1], b[2], b[3]);
  const webp = String.fromCharCode(b[8], b[9], b[10], b[11]);
  if (riff === "RIFF" && webp === "WEBP")
    return { ext: "webp", contentType: "image/webp" };
  return null;
}
export function sniffEvidenceType(bytes) {
  const img = sniffImageType(bytes);
  if (img) return img;
  const b = toBytes(bytes);
  if (b && b.length >= 5
      && String.fromCharCode(b[0], b[1], b[2], b[3], b[4]) === "%PDF-")
    return { ext: "pdf", contentType: "application/pdf" };
  return null;
}
function toBytes(bytes) {
  if (!bytes) return null;
  if (bytes instanceof Uint8Array) return bytes;
  if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
  if (Array.isArray(bytes)) return Uint8Array.from(bytes);
  return null;
}

/** Size gate shared by photo/evidence uploads (before sniffing). */
export function validateUploadSize(size, maxBytes = MAX_PHOTO_BYTES) {
  if (!Number.isFinite(size) || size <= 0) return "File is empty";
  if (size > maxBytes) return "File must be 5 MB or smaller";
  return null;
}
