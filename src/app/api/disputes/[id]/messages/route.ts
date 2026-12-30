import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, badRequest, forbidden, serverError } from "@/lib/security";
import { validateMessage, isOpenDispute } from "@/lib/chat-logic.mjs";
import { notifyUser } from "@/lib/notify";
import {
  guardMutation, requireApiUser, adminClient, notFound, conflict,
} from "../../../chat/_server";
import { getDispute, isDisputeParty, isAdminUser } from "../../_server";

type Ctx = { params: Promise<{ id: string }> };
const schema = z.object({ body: z.string().max(4000) });

/** Reply on a dispute (party or admin; closed disputes are read-only). */
export async function POST(request: Request, { params }: Ctx) {
  const o = guardMutation(request); if (o) return o;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return notFound("Dispute not found");
  const auth = await requireApiUser("dispute-reply", 30);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Message is too long");
  const v = validateMessage(parsed.data.body);
  if (!v.ok) return badRequest(v.error);
  try {
    const admin = await adminClient();
    const dispute = await getDispute(admin, id);
    if (!dispute) return notFound("Dispute not found");
    const adminUser = await isAdminUser(auth.user.id);
    if (!adminUser && !isDisputeParty(dispute, auth.user.id)) return forbidden();
    if (!isOpenDispute(dispute.status))
      return conflict("This dispute is closed");
    const { data: msg, error } = await admin.from("dispute_messages").insert({
      dispute_id: id, sender_id: auth.user.id, body: v.body, is_admin: adminUser,
    }).select("id,created_at").single();
    if (error || !msg) return serverError();
    await admin.from("disputes")
      .update({ updated_at: new Date().toISOString() }).eq("id", id);
    const vars = { code: dispute.bookings?.booking_code,
      date: dispute.bookings?.event_date };
    for (const uid of [dispute.bookings?.customer_id, dispute.vendors?.owner_id])
      if (uid && uid !== auth.user.id)
        await notifyUser(uid, "dispute_opened", vars, dispute.booking_id);
    return NextResponse.json({ message: {
      id: msg.id, body: v.body, isAdmin: adminUser, mine: true,
      createdAt: msg.created_at,
      senderName: adminUser ? "ShadiDate support" : "You",
    } }, { status: 201 });
  } catch { return serverError(); }
}
