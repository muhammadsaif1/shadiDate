import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, badRequest, forbidden, serverError } from "@/lib/security";
import {
  canTransitionDispute, DISPUTE_STATUSES,
} from "@/lib/chat-logic.mjs";
import { auditLog } from "@/lib/audit";
import { notifyUser, bookingEvent } from "@/lib/notify";
import {
  guardMutation, requireApiUser, adminClient, signedUrl, notFound, profileNames,
} from "../../chat/_server";
import {
  getDispute, isDisputeParty, isAdminUser, syncBookingDispute, disputeSummary,
} from "../_server";

type Ctx = { params: Promise<{ id: string }> };

/** Dispute detail + timeline + evidence (5-min signed URLs, paths never sent). */
export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return notFound("Dispute not found");
  const auth = await requireApiUser("dispute-detail", 120);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const dispute = await getDispute(admin, id);
    if (!dispute) return notFound("Dispute not found");
    const adminUser = await isAdminUser(auth.user.id);
    if (!adminUser && !isDisputeParty(dispute, auth.user.id)) return forbidden();
    const { data: msgs } = await admin.from("dispute_messages")
      .select("id,sender_id,body,is_admin,created_at")
      .eq("dispute_id", id).order("created_at", { ascending: true }).limit(300);
    const names = await profileNames(admin,
      (msgs ?? []).map((m) => m.sender_id));
    const evidence = [];
    for (const [i, path] of (dispute.evidence_paths ?? []).entries())
      evidence.push({ index: i, name: path.split("/").pop() ?? `evidence-${i + 1}`,
        url: await signedUrl(admin, "dispute-evidence", path) });
    return NextResponse.json({
      me: auth.user.id, isAdmin: adminUser,
      dispute: disputeSummary(dispute, auth.user.id),
      messages: (msgs ?? []).map((m) => ({
        id: m.id, body: m.body, isAdmin: m.is_admin,
        mine: m.sender_id === auth.user.id, createdAt: m.created_at,
        senderName: m.is_admin ? "ShadiDate support"
          : (names.get(m.sender_id) ?? "Party"),
      })),
      evidence,
    });
  } catch { return serverError(); }
}

const patchSchema = z.object({
  status: z.enum(DISPUTE_STATUSES as [string, ...string[]]),
  adminResponse: z.string().trim().max(4000).optional(),
  resolution: z.string().trim().max(4000).optional(),
});

/** Admin decision: status transition + response/resolution, audit-logged,
 *  bookings.dispute_* synced, parties notified. */
export async function PATCH(request: Request, { params }: Ctx) {
  const o = guardMutation(request); if (o) return o;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return notFound("Dispute not found");
  const auth = await requireApiUser("dispute-admin", 30);
  if ("error" in auth) return auth.error;
  if (!(await isAdminUser(auth.user.id))) return forbidden();
  const parsed = patchSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check dispute update details");
  const { status, adminResponse, resolution } = parsed.data;
  try {
    const admin = await adminClient();
    const dispute = await getDispute(admin, id);
    if (!dispute) return notFound("Dispute not found");
    if (!canTransitionDispute(dispute.status, status))
      return badRequest(`Cannot move a ${dispute.status} dispute to ${status}`);
    if ((status === "resolved" || status === "rejected")
        && !resolution && !dispute.resolution)
      return badRequest("A resolution note is required to close a dispute");
    const now = new Date().toISOString();
    const { data: updated, error } = await admin.from("disputes").update({
      status, updated_at: now,
      admin_response: adminResponse ?? dispute.admin_response,
      resolution: resolution ?? dispute.resolution,
      resolved_at: status === "resolved" || status === "rejected" ? now : null,
    }).eq("id", id)
      .select("id,booking_id,status,subject,resolution").single();
    if (error || !updated) return serverError();
    if (adminResponse)
      await admin.from("dispute_messages").insert({
        dispute_id: id, sender_id: auth.user.id,
        body: adminResponse.slice(0, 2000), is_admin: true,
      });
    await syncBookingDispute(admin, updated);
    await bookingEvent(dispute.booking_id, auth.user.id,
      status === "resolved" ? "dispute_resolved" : `dispute_${status}`,
      resolution ?? adminResponse);
    await auditLog(auth.user.id, "dispute.update", "dispute", id,
      { from: dispute.status, to: status });
    const vars = { code: dispute.bookings?.booking_code,
      date: dispute.bookings?.event_date };
    await notifyUser(dispute.bookings?.customer_id, "dispute_opened", vars,
      dispute.booking_id);
    await notifyUser(dispute.vendors?.owner_id, "dispute_opened", vars,
      dispute.booking_id);
    return NextResponse.json({ ok: true, status });
  } catch { return serverError(); }
}
