import { NextResponse } from "next/server";
import { z } from "zod";
import { forbidden, serverError } from "@/lib/security";
import { auditLog } from "@/lib/audit";
import {
  guardMutation, requireApiUser, adminClient, getConversation,
  isConvParticipant, deleteTempPhotos, notFound,
} from "../../../_server";

type Ctx = { params: Promise<{ id: string }> };

/** Close a conversation: deletes ALL its temporary photos from storage and
 *  nulls their paths immediately (text history remains for both parties).
 *  Idempotent — closing an already-closed conversation still sweeps photos. */
export async function POST(request: Request, { params }: Ctx) {
  const o = guardMutation(request); if (o) return o;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return notFound("Conversation not found");
  const auth = await requireApiUser("chat-close", 20);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const conv = await getConversation(admin, id);
    if (!conv) return notFound("Conversation not found");
    if (!isConvParticipant(conv, auth.user.id)) return forbidden();
    const { data: photos } = await admin.from("chat_messages")
      .select("id,temp_photo_path").eq("conversation_id", id)
      .not("temp_photo_path", "is", null);
    const deleted = await deleteTempPhotos(admin, photos ?? []);
    const { error } = await admin.from("conversations")
      .update({ status: "closed", updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return serverError();
    await auditLog(auth.user.id, "chat.close", "conversation", id,
      { photosDeleted: deleted });
    return NextResponse.json({ ok: true, status: "closed", photosDeleted: deleted });
  } catch { return serverError(); }
}
