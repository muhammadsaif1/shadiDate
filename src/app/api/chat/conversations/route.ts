import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, badRequest, serverError } from "@/lib/security";
import { unreadByConversation } from "@/lib/chat-logic.mjs";
import {
  guardMutation, requireApiUser, adminClient, profileNames, isConvParticipant,
  type ConversationRow,
} from "../_server";

const createSchema = z.object({
  vendorId: z.string().uuid().optional(),
  vendorSlug: z.string().trim().min(1).max(120).optional(),
}).refine((d) => d.vendorId || d.vendorSlug, { message: "vendor required" });

/** Get-or-create my conversation with an approved vendor (reopens if closed;
 *  temp photos from before the close were already deleted). */
export async function POST(request: Request) {
  const o = guardMutation(request); if (o) return o;
  const auth = await requireApiUser("chat-create", 20);
  if ("error" in auth) return auth.error;
  const parsed = createSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Choose a vendor to message");
  try {
    const admin = await adminClient();
    let q = admin.from("vendors").select("id,owner_id,business_name,slug,status");
    q = parsed.data.vendorId ? q.eq("id", parsed.data.vendorId)
      : q.eq("slug", parsed.data.vendorSlug as string);
    const { data: vendor } = await q.maybeSingle();
    if (!vendor || vendor.status !== "approved")
      return badRequest("Vendor is not available for chat");
    if (vendor.owner_id === auth.user.id)
      return badRequest("You cannot chat with your own vendor listing");

    const { data: existing } = await admin.from("conversations")
      .select("id,status").eq("customer_id", auth.user.id)
      .eq("vendor_id", vendor.id).maybeSingle();
    if (existing) {
      if (existing.status === "closed")
        await admin.from("conversations")
          .update({ status: "open", updated_at: new Date().toISOString() })
          .eq("id", existing.id);
      return NextResponse.json({ conversationId: existing.id, vendorName: vendor.business_name });
    }
    const { data: created, error } = await admin.from("conversations").insert({
      customer_id: auth.user.id, vendor_id: vendor.id,
      vendor_owner_id: vendor.owner_id,
    }).select("id").single();
    if (error || !created) {
      // Unique(customer,vendor) race: return the winner's row.
      const { data: raced } = await admin.from("conversations").select("id")
        .eq("customer_id", auth.user.id).eq("vendor_id", vendor.id).maybeSingle();
      if (raced) return NextResponse.json(
        { conversationId: raced.id, vendorName: vendor.business_name });
      return serverError();
    }
    return NextResponse.json(
      { conversationId: created.id, vendorName: vendor.business_name }, { status: 201 });
  } catch { return serverError(); }
}

/** My conversations (as customer or vendor owner) with unread + last message. */
export async function GET() {
  const auth = await requireApiUser("chat-list", 120);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const me = auth.user.id;
    const { data: convs, error } = await admin.from("conversations")
      .select("id,customer_id,vendor_id,vendor_owner_id,status,last_message_at,created_at,vendors(business_name,slug)")
      .or(`customer_id.eq.${me},vendor_owner_id.eq.${me}`)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(100);
    if (error) return serverError();
    const rows = (convs ?? []) as unknown as ConversationRow[];
    const ids = rows.map((c) => c.id);
    let unread: Record<string, number> = {};
    const lastByConv = new Map<string, { body: string; kind: string; created_at: string; sender_id: string }>();
    if (ids.length) {
      const { data: msgs } = await admin.from("chat_messages")
        .select("conversation_id,sender_id,body,kind,read_at,created_at")
        .in("conversation_id", ids)
        .order("created_at", { ascending: false }).limit(1000);
      unread = unreadByConversation(msgs ?? [], me) as Record<string, number>;
      for (const m of msgs ?? [])
        if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m);
    }
    const names = await profileNames(admin,
      rows.map((c) => c.customer_id === me ? c.vendor_owner_id : c.customer_id));
    return NextResponse.json({
      me,
      conversations: rows.filter((c) => isConvParticipant(c, me)).map((c) => {
        const last = lastByConv.get(c.id);
        const iAmCustomer = c.customer_id === me;
        return {
          id: c.id, status: c.status, lastMessageAt: c.last_message_at,
          vendorName: c.vendors?.business_name ?? "Vendor",
          vendorSlug: c.vendors?.slug ?? null,
          otherPartyName: iAmCustomer
            ? (c.vendors?.business_name ?? "Vendor")
            : (names.get(c.customer_id) ?? "Customer"),
          unread: unread[c.id] ?? 0,
          lastMessage: last
            ? { preview: last.kind === "photo" ? "📷 Photo" : last.body.slice(0, 120),
                createdAt: last.created_at, mine: last.sender_id === me }
            : null,
        };
      }),
    });
  } catch { return serverError(); }
}
