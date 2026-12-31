import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, badRequest, forbidden, serverError } from "@/lib/security";
import {
  DISPUTE_STATUSES, validateAdminDisputeUpdate, normalizeDisputeStatus,
  allowedNextStatuses,
} from "@/lib/dispute-logic.mjs";
import { auditLog } from "@/lib/audit";
import { bookingEvent } from "@/lib/notify";
import {
  guardMutation, requireApiUser, adminClient, signedUrl, notFound, profileNames,
} from "../../chat/_server";
import {
  getDispute, isDisputeParty, isAdminUser, syncBookingDispute, disputeSummary,
  setupMissingResponse, notifyDisputeParties, disputePartyIds,
} from "../_server";

type Ctx = { params: Promise<{ id: string }> };
const codedNotFound = () => NextResponse.json(
  { error: "Dispute not found", code: "not_found" }, { status: 404 });

/**
 * Dispute detail + timeline + evidence (5-min signed URLs, paths never
 * sent). Parties and admin only — unrelated users get 403. Admins also
 * get transaction/party detail + booking/audit activity; parties do not
 * receive the other side's account details beyond display names.
 */
export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return codedNotFound();
  const auth = await requireApiUser("dispute-detail", 120);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const { dispute, error } = await getDispute(admin, id);
    if (error) return setupMissingResponse(error) ?? serverError();
    if (!dispute) return codedNotFound();
    const adminUser = await isAdminUser(auth.user.id);
    if (!adminUser && !isDisputeParty(dispute, auth.user.id)) return forbidden();
    const { data: msgs, error: msgError } = await admin
      .from("dispute_messages")
      .select("id,sender_id,body,is_admin,created_at")
      .eq("dispute_id", id).order("created_at", { ascending: true }).limit(300);
    if (msgError) return setupMissingResponse(msgError) ?? serverError();
    const partyIds = disputePartyIds(dispute);
    const names = await profileNames(admin, [
      ...(msgs ?? []).map((m) => m.sender_id),
      dispute.opened_by, partyIds.customerId ?? "", partyIds.vendorOwnerId ?? "",
    ]);
    const evidence = [];
    for (const [i, path] of (dispute.evidence_paths ?? []).entries())
      evidence.push({ index: i, name: path.split("/").pop() ?? `evidence-${i + 1}`,
        url: await signedUrl(admin, "dispute-evidence", path) });
    let adminDetail = null;
    if (adminUser) {
      const [events, audits] = await Promise.all([
        admin.from("booking_events")
          .select("id,actor_id,event,note,created_at")
          .eq("booking_id", dispute.booking_id)
          .order("created_at", { ascending: true }).limit(100),
        admin.from("audit_logs")
          .select("id,actor_id,action,metadata,created_at")
          .eq("entity", "dispute").eq("entity_id", id)
          .order("created_at", { ascending: true }).limit(100),
      ]);
      adminDetail = {
        bookingCode: dispute.bookings?.booking_code ?? null,
        eventDate: dispute.bookings?.event_date ?? null,
        bookingStatus: dispute.bookings?.status ?? null,
        totalPkr: dispute.bookings?.total_pkr ?? null,
        tokenPkr: dispute.bookings?.token_pkr ?? null,
        customerName: names.get(partyIds.customerId ?? "") ?? "Customer",
        vendorName: dispute.vendors?.business_name ?? "Vendor",
        vendorSlug: dispute.vendors?.slug ?? null,
        vendorOwnerName: names.get(partyIds.vendorOwnerId ?? "") ?? "Vendor owner",
        openedByName: names.get(dispute.opened_by) ?? "Party",
        activity: [
          ...(events.data ?? []).map((e) => ({
            id: `be-${e.id}`, at: e.created_at, kind: e.event,
            note: e.note, actor: e.actor_id ? (names.get(e.actor_id) ?? "Party") : "System",
          })),
          ...(audits.data ?? []).map((a) => ({
            id: `au-${a.id}`, at: a.created_at, kind: a.action,
            note: null as string | null,
            actor: a.actor_id ? (names.get(a.actor_id) ?? "Admin") : "System",
          })),
        ].sort((a, b) => a.at.localeCompare(b.at)),
      };
    }
    return NextResponse.json({
      me: auth.user.id, isAdmin: adminUser,
      dispute: disputeSummary(dispute, auth.user.id, adminUser),
      allowedNextStatuses: adminUser
        ? allowedNextStatuses(dispute.status) : undefined,
      messages: (msgs ?? []).map((m) => ({
        id: m.id, body: m.body, isAdmin: m.is_admin,
        mine: m.sender_id === auth.user.id, createdAt: m.created_at,
        senderName: m.is_admin ? "ShadiDate support"
          : (names.get(m.sender_id) ?? "Party"),
      })),
      evidence, adminDetail,
    });
  } catch { return serverError(); }
}

const patchSchema = z.object({
  status: z.enum(DISPUTE_STATUSES as [string, ...string[]]),
  adminResponse: z.string().trim().max(4000).optional(),
  resolution: z.string().trim().max(4000).optional(),
});

/**
 * Admin decision: status transition (incl. awaiting_user/awaiting_vendor
 * info requests and closed), response posted to the timeline for BOTH
 * parties, resolution/reason required to finish, audit + booking-event
 * recorded, bookings.dispute_* synced, both parties notified.
 * Pre-0007, awaiting/closed hit 0006's check constraint and return the
 * coded setup-missing 503 instead of corrupting state or a bare 500.
 */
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
    const { dispute, error: getError } = await getDispute(admin, id);
    if (getError) return setupMissingResponse(getError) ?? serverError();
    if (!dispute) return codedNotFound();
    const v = validateAdminDisputeUpdate({
      from: dispute.status, to: status, adminResponse, resolution,
      existingResolution: dispute.resolution ?? undefined,
    });
    if (!v.ok) {
      const msg = v.code === "resolution_required"
        ? "A resolution / reason is required to resolve, reject or close a dispute"
        : v.code === "response_required"
          ? "Write what information you need before requesting it from a party"
          : `Cannot move a ${normalizeDisputeStatus(dispute.status)} dispute to ${status}`;
      return NextResponse.json({ error: msg, code: v.code }, { status: 400 });
    }
    const now = new Date().toISOString();
    const terminal = ["resolved", "rejected", "closed"].includes(status);
    const { data: updated, error } = await admin.from("disputes").update({
      status, updated_at: now,
      admin_response: adminResponse ?? dispute.admin_response,
      resolution: resolution ?? dispute.resolution,
      resolved_at: terminal ? (dispute.resolved_at ?? now) : null,
    }).eq("id", id)
      .select("id,booking_id,status,subject,resolution").single();
    if (error || !updated) return setupMissingResponse(error) ?? serverError();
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
      { from: normalizeDisputeStatus(dispute.status), to: status });
    await notifyDisputeParties(dispute, auth.user.id);
    return NextResponse.json({ ok: true, status });
  } catch { return serverError(); }
}
