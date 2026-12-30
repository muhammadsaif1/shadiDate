import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateMessage, validateDisputeInput, photoExpiresAt, isPhotoExpired,
  shouldDeletePhoto, isParticipant, unreadCount, unreadByConversation,
  canTransitionDispute, isOpenDispute, bookingDisputeStatus,
  sniffImageType, sniffEvidenceType, validateUploadSize,
  MAX_MESSAGE_LEN, MAX_PHOTO_BYTES,
} from "../src/lib/chat-logic.mjs";

test("validateMessage trims, rejects empty/oversize/non-string", () => {
  assert.deepEqual(validateMessage("  Assalamualaikum  "),
    { ok: true, body: "Assalamualaikum" });
  assert.equal(validateMessage("   ").ok, false);
  assert.equal(validateMessage("").ok, false);
  assert.equal(validateMessage(null).ok, false);
  assert.equal(validateMessage(42).ok, false);
  assert.equal(validateMessage("x".repeat(MAX_MESSAGE_LEN)).ok, true);
  assert.equal(validateMessage("x".repeat(MAX_MESSAGE_LEN + 1)).ok, false);
});

test("validateDisputeInput enforces subject/category/description", () => {
  const good = { subject: "Vendor did not arrive", category: "service_not_provided",
    description: "The hall was locked on the event day." };
  assert.equal(validateDisputeInput(good).ok, true);
  assert.equal(validateDisputeInput({ ...good, subject: "hi" }).ok, false);
  assert.equal(validateDisputeInput({ ...good, category: "rude" }).ok, false);
  assert.equal(validateDisputeInput({ ...good, description: "short" }).ok, false);
  assert.equal(validateDisputeInput({}).ok, false);
  for (const c of ["quality", "payment", "cancellation", "other"])
    assert.equal(validateDisputeInput({ ...good, category: c }).ok, true);
});

test("temp photo expiry is +24h and drives deletion", () => {
  const up = "2026-12-30T10:00:00.000Z";
  assert.equal(photoExpiresAt(up), "2026-12-31T10:00:00.000Z");
  assert.equal(photoExpiresAt("not-a-date"), null);
  const msg = { temp_photo_path: "c1/a.jpg", expires_at: photoExpiresAt(up) };
  assert.equal(isPhotoExpired(msg, "2026-12-31T09:59:59.000Z"), false);
  assert.equal(isPhotoExpired(msg, "2026-12-31T10:00:00.000Z"), true);
  // No path (already cleaned) is never "expired" again.
  assert.equal(isPhotoExpired({ temp_photo_path: null, expires_at: up }, up), false);
  assert.equal(shouldDeletePhoto(msg, "open", "2026-12-30T11:00:00.000Z"), false);
  assert.equal(shouldDeletePhoto(msg, "closed", "2026-12-30T11:00:00.000Z"), true);
  assert.equal(shouldDeletePhoto(msg, "open", "2027-01-01T00:00:00.000Z"), true);
  assert.equal(shouldDeletePhoto({ temp_photo_path: null }, "closed", up), false);
});

test("participants and unread counts only count the other party", () => {
  const conv = { customer_id: "cust", vendor_owner_id: "vend" };
  assert.equal(isParticipant(conv, "cust"), true);
  assert.equal(isParticipant(conv, "vend"), true);
  assert.equal(isParticipant(conv, "stranger"), false);
  assert.equal(isParticipant(conv, null), false);
  const msgs = [
    { conversation_id: "a", sender_id: "vend", read_at: null },
    { conversation_id: "a", sender_id: "vend", read_at: "2026-12-30T00:00:00Z" },
    { conversation_id: "a", sender_id: "cust", read_at: null },
    { conversation_id: "b", sender_id: "vend", read_at: null },
  ];
  assert.equal(unreadCount(msgs, "cust"), 2);
  assert.equal(unreadCount(msgs, "vend"), 1);
  assert.deepEqual(unreadByConversation(msgs, "cust"), { a: 1, b: 1 });
  assert.deepEqual(unreadByConversation([], "cust"), {});
});

test("dispute transitions and booking projection", () => {
  assert.equal(canTransitionDispute("open", "under_review"), true);
  assert.equal(canTransitionDispute("open", "resolved"), true);
  assert.equal(canTransitionDispute("under_review", "rejected"), true);
  assert.equal(canTransitionDispute("resolved", "open"), false);
  assert.equal(canTransitionDispute("rejected", "under_review"), false);
  assert.equal(canTransitionDispute("open", "open"), true);
  assert.equal(canTransitionDispute("bogus", "open"), false);
  assert.equal(isOpenDispute("open"), true);
  assert.equal(isOpenDispute("under_review"), true);
  assert.equal(isOpenDispute("resolved"), false);
  assert.equal(bookingDisputeStatus("open"), "open");
  assert.equal(bookingDisputeStatus("under_review"), "open");
  assert.equal(bookingDisputeStatus("resolved"), "resolved");
  assert.equal(bookingDisputeStatus("rejected"), "none");
});

test("magic-byte sniffing ignores declared type, catches fakes", () => {
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]);
  const pdf = new Uint8Array([...Buffer.from("%PDF-1.7"), 0, 0, 0, 0]);
  const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(sniffImageType(jpg).ext, "jpg");
  assert.equal(sniffImageType(png).contentType, "image/png");
  assert.equal(sniffImageType(webp).ext, "webp");
  assert.equal(sniffImageType(pdf), null); // pdf is not a chat photo
  assert.equal(sniffImageType(exe), null);
  assert.equal(sniffImageType(new Uint8Array([0xff, 0xd8])), null); // too short
  assert.equal(sniffEvidenceType(pdf).ext, "pdf");
  assert.equal(sniffEvidenceType(jpg).ext, "jpg");
  assert.equal(sniffEvidenceType(exe), null);
});

test("upload size gate", () => {
  assert.equal(validateUploadSize(1024), null);
  assert.equal(validateUploadSize(MAX_PHOTO_BYTES), null);
  assert.match(validateUploadSize(MAX_PHOTO_BYTES + 1), /5 MB/);
  assert.match(validateUploadSize(0), /empty/);
});
