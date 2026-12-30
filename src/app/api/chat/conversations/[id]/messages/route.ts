import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, badRequest, forbidden, serverError } from "@/lib/security";
import {
  validateMessage, shouldDeletePhoto, isPhotoExpired,
} from "@/lib/chat-logic.mjs";
import {
  guardMutation, requireApiUser, adminClient, getConversation,
  isConvParticipant, signedUrl, deleteTempPhotos, notFound, conflict, profileNames,
} from "../../../_server";

type Ctx = { params: Promise<{ id: string }> };
const idSchema = z.string().uuid();

/** Messages for a conversation I belong to. Marks the other party's
 *  messages read, lazily deletes expired temp photos, and returns photo
 *  messages with a fresh 5-minute signed URL (never a stored URL/path). */
export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return notFound("Conversation not found");
  const auth = await requireApiUser("chat-messages", 240);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const conv = await getConversation(admin, id);
    if (!conv) return notFound("Conversation not found");
    if (!isConvParticipant(conv, auth.user.id)) return forbidden();

    const { data: rows, error } = await admin.from("chat_messages")
      .select("id,sender_id,body,kind,temp_photo_path,expires_at,read_at,created_at")
      .eq("conversation_id", id)
      .order("created_at", { ascending: false }).limit(200);
    if (error) return serverError();
    const messages = (rows ?? []).reverse();
    const now = new Date().toISOString();

    // Lazy expiry: don't wait for cron to remove a dead photo we just saw.
    const dead = messages.filter((m) => shouldDeletePhoto(m, conv.status, now));
    if (dead.length) {
      await deleteTempPhotos(admin, dead);
      for (const m of dead) { m.temp_photo_path = null; m.expires_at = null; }
    }
    await admin.from("chat_messages").update({ read_at: now })
      .eq("conversation_id", id).neq("sender_id", auth.user.id).is("read_at", null);

    const names = await profileNames(admin, [conv.customer_id, conv.vendor_owner_id]);
    const out = [];
    for (const m of messages) {
      out.push({
        id: m.id, senderId: m.sender_id, mine: m.sender_id === auth.user.id,
        body: m.body, kind: m.kind, createdAt: m.created_at,
        readAt: m.read_at, expiresAt: m.expires_at,
        photoUrl: m.kind === "photo" && m.temp_photo_path
          ? await signedUrl(admin, "chat-temp", m.temp_photo_path) : null,
        photoGone: m.kind === "photo" && !m.temp_photo_path,
        photoExpired: isPhotoExpired(m, now),
      });
    }
    return NextResponse.json({
      me: auth.user.id,
      conversation: {
        id: conv.id, status: conv.status,
        vendorName: conv.vendors?.business_name ?? "Vendor",
        vendorSlug: conv.vendors?.slug ?? null,
        otherPartyName: conv.customer_id === auth.user.id
          ? (conv.vendors?.business_name ?? "Vendor")
          : (names.get(conv.customer_id) ?? "Customer"),
      },
      messages: out,
    });
  } catch { return serverError(); }
}

const sendSchema = z.object({ body: z.string().max(4000) });

/** Send a text message (conversation must be open). */
export async function POST(request: Request, { params }: Ctx) {
  const o = guardMutation(request); if (o) return o;
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return notFound("Conversation not found");
  const auth = await requireApiUser("chat-send", 60);
  if ("error" in auth) return auth.error;
  const parsed = sendSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Message is too long");
  const v = validateMessage(parsed.data.body);
  if (!v.ok) return badRequest(v.error);
  try {
    const admin = await adminClient();
    const conv = await getConversation(admin, id);
    if (!conv) return notFound("Conversation not found");
    if (!isConvParticipant(conv, auth.user.id)) return forbidden();
    if (conv.status !== "open")
      return conflict("This conversation is closed");
    const now = new Date().toISOString();
    const { data: msg, error } = await admin.from("chat_messages").insert({
      conversation_id: id, sender_id: auth.user.id, body: v.body, kind: "text",
    }).select("id,created_at").single();
    if (error || !msg) return serverError();
    await admin.from("conversations")
      .update({ last_message_at: now, updated_at: now }).eq("id", id);
    return NextResponse.json({ message: {
      id: msg.id, senderId: auth.user.id, mine: true, body: v.body,
      kind: "text", createdAt: msg.created_at, photoUrl: null,
    } }, { status: 201 });
  } catch { return serverError(); }
}
