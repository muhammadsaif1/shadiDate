import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, badRequest, forbidden, serverError } from "@/lib/security";
import { validateMessage } from "@/lib/chat-logic.mjs";
import {
  isLiveDispute, statusAfterReply, disputeRole, normalizeDisputeStatus,
} from "@/lib/dispute-logic.mjs";
import { auditLog } from "@/lib/audit";
import { bookingEvent } from "@/lib/notify";
import {
  guardMutation, requireApiUser, adminClient, conflict,
} from "../../../chat/_server";
import {
  getDispute, isDisputeParty, isAdminUser, setupMissingResponse,
  notifyDisputeParties, disputePartyIds, syncBookingDispute,
} from "../../_server";

type Ctx = { params: Promise<{ id: string }> };
const schema = z.object({ body: z.string().max(4000) });
const codedNotFound = () => NextResponse.json(
  { error: "Dispute not found", code: "not_found" }, { status: 404 });

/**
 * Reply on a dispute (party or admin; finished disputes are read-only).
 * If admin was awaiting this party, their reply returns the dispute to
 * under_review automatically. The other party is notified.
 */
export async function POST(request: Request, { params }: Ctx) {
  const o = guardMutation(request); if (o) return o;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return codedNotFound();
  const auth = await requireApiUser("dispute-reply", 30);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Message is too long");
  const v = validateMessage(parsed.data.body);
  if (!v.ok) return badRequest(v.error);
  try {
    const admin = await adminClient();
    const { dispute, error: getError } = await getDispute(admin, id);
    if (getError) return setupMissingResponse(getError) ?? serverError();
    if (!dispute) return codedNotFound();
    const adminUser = await isAdminUser(auth.user.id);
    if (!adminUser && !isDisputeParty(dispute, auth.user.id)) return forbidden();
    if (!isLiveDispute(dispute.status))
      return conflict("This dispute is finished");
    const { data: msg, error } = await admin.from("dispute_messages").insert({
      dispute_id: id, sender_id: auth.user.id, body: v.body, is_admin: adminUser,
    }).select("id,created_at").single();
    if (error || !msg) return setupMissingResponse(error) ?? serverError();
    const role = disputeRole(disputePartyIds(dispute), auth.user.id, adminUser);
    const next = statusAfterReply(dispute.status, role);
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (next !== normalizeDisputeStatus(dispute.status)) patch.status = next;
    const { error: updError } = await admin.from("disputes")
      .update(patch).eq("id", id);
    if (updError && patch.status) {
      // Pre-0007 the awaiting_* row could not exist, so this is defensive:
      // the reply itself is saved; report setup state honestly.
      const setup = setupMissingResponse(updError);
      if (setup) return setup;
    }
    if (patch.status) {
      await syncBookingDispute(admin, { ...dispute, status: next });
      await bookingEvent(dispute.booking_id, auth.user.id,
        "dispute_under_review", "Awaited party replied");
      await auditLog(auth.user.id, "dispute.reply_status", "dispute", id,
        { from: normalizeDisputeStatus(dispute.status), to: next });
    }
    await notifyDisputeParties(dispute, auth.user.id);
    return NextResponse.json({ message: {
      id: msg.id, body: v.body, isAdmin: adminUser, mine: true,
      createdAt: msg.created_at,
      senderName: adminUser ? "ShadiDate support" : "You",
    }, status: next }, { status: 201 });
  } catch { return serverError(); }
}
