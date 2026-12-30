import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, forbidden, serverError } from "@/lib/security";
import {
  sniffImageType, validateUploadSize, validateMessage, photoExpiresAt,
  MAX_PHOTO_BYTES,
} from "@/lib/chat-logic.mjs";
import {
  guardMutation, requireApiUser, adminClient, getConversation,
  isConvParticipant, signedUrl, readUpload, notFound, conflict,
} from "../../../_server";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Temporary photo message: JPG/PNG/WebP <=5MB, verified by magic bytes
 * (declared MIME ignored), stored in the PRIVATE chat-temp bucket at
 * {conversationId}/{uuid}.ext via service role. Only the path is stored;
 * it expires in 24h and is deleted with the file on close/expiry.
 */
export async function POST(request: Request, { params }: Ctx) {
  const o = guardMutation(request); if (o) return o;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return notFound("Conversation not found");
  const auth = await requireApiUser("chat-photo", 20);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const conv = await getConversation(admin, id);
    if (!conv) return notFound("Conversation not found");
    if (!isConvParticipant(conv, auth.user.id)) return forbidden();
    if (conv.status !== "open") return conflict("This conversation is closed");

    const up = await readUpload(request, MAX_PHOTO_BYTES);
    if ("error" in up) return badRequest(up.error);
    const sizeError = validateUploadSize(up.buffer.length, MAX_PHOTO_BYTES);
    if (sizeError) return badRequest(sizeError);
    const sniffed = sniffImageType(up.buffer);
    if (!sniffed) return badRequest("Only JPG, PNG or WebP images are allowed");
    let caption = "";
    if (up.caption.trim()) {
      const v = validateMessage(up.caption);
      if (!v.ok) return badRequest(v.error);
      caption = v.body ?? "";
    }
    const path = `${id}/${crypto.randomUUID()}.${sniffed.ext}`;
    const { error: upErr } = await admin.storage.from("chat-temp")
      .upload(path, up.buffer, { contentType: sniffed.contentType, upsert: false });
    if (upErr) return serverError();
    const now = new Date().toISOString();
    const expiresAt = photoExpiresAt(now);
    const { data: msg, error } = await admin.from("chat_messages").insert({
      conversation_id: id, sender_id: auth.user.id, body: caption,
      kind: "photo", temp_photo_path: path, expires_at: expiresAt,
    }).select("id,created_at").single();
    if (error || !msg) {
      await admin.storage.from("chat-temp").remove([path]); // no orphans
      return serverError();
    }
    await admin.from("conversations")
      .update({ last_message_at: now, updated_at: now }).eq("id", id);
    return NextResponse.json({ message: {
      id: msg.id, senderId: auth.user.id, mine: true, body: caption,
      kind: "photo", createdAt: msg.created_at, expiresAt,
      photoUrl: await signedUrl(admin, "chat-temp", path),
    } }, { status: 201 });
  } catch { return serverError(); }
}
