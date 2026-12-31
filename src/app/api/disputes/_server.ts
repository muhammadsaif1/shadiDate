import { NextResponse } from "next/server";
import {
  normalizeDisputeStatus, isLiveDispute, bookingDisputeProjection,
  isMissingDisputeSetupError, isDisputeStatusConstraintError,
  disputeRole, LIVE_DISPUTE_STATUSES,
} from "@/lib/dispute-logic.mjs";
import type { Admin } from "../chat/_server";

/** Dispute row + party resolution shared by /api/disputes/** routes. */
export interface DisputeRow {
  id: string; booking_id: string; opened_by: string; vendor_id: string;
  subject: string; category: string; description: string; status: string;
  admin_response: string | null; resolution: string | null;
  evidence_paths: string[]; created_at: string; updated_at: string;
  resolved_at: string | null;
  bookings?: {
    booking_code: string; event_date: string; customer_id: string;
    status: string; total_pkr: number; token_pkr: number;
  } | null;
  vendors?: { business_name: string; owner_id: string; slug: string } | null;
}
export const DISPUTE_SELECT =
  "id,booking_id,opened_by,vendor_id,subject,category,description,status," +
  "admin_response,resolution,evidence_paths,created_at,updated_at,resolved_at," +
  "bookings(booking_code,event_date,customer_id,status,total_pkr,token_pkr)," +
  "vendors(business_name,owner_id,slug)";

export interface DbError { code?: string; message?: string; details?: string }

/**
 * THE live root cause this guards: migration 0006 (disputes tables +
 * dispute-evidence bucket) not yet run on the live Supabase. Every route
 * used to swallow that as a generic 500 / fake 404, so disputes looked
 * "broken/blank". Now it is a clear, coded 503 the UI localises (EN/UR)
 * naming the missing migration. Also covers a Phase 6 status
 * (awaiting/closed) hitting 0006's narrower check constraint pre-0007.
 */
export function setupMissingResponse(error: DbError | null | undefined) {
  if (!isMissingDisputeSetupError(error)
      && !isDisputeStatusConstraintError(error)) return null;
  return NextResponse.json({
    error: "Disputes are not set up on the server yet "
      + "(database migration 0006/0007 has not been run). "
      + "Your bookings are safe — please try again later.",
    code: "dispute_setup_missing",
  }, { status: 503 });
}

/** Fetch one dispute; DB errors are returned, never masked as "not found". */
export async function getDispute(admin: Admin, id: string):
  Promise<{ dispute: DisputeRow | null; error: DbError | null }> {
  const { data, error } = await admin.from("disputes").select(DISPUTE_SELECT)
    .eq("id", id).maybeSingle();
  return { dispute: (data ?? null) as unknown as DisputeRow | null, error };
}
export function disputePartyIds(d: DisputeRow) {
  return {
    openedBy: d.opened_by,
    customerId: d.bookings?.customer_id,
    vendorOwnerId: d.vendors?.owner_id,
  };
}
/** Parties: opener, booking customer, vendor owner. Admin handled separately. */
export function isDisputeParty(d: DisputeRow, userId: string) {
  const ids = disputePartyIds(d);
  return ids.openedBy === userId || ids.customerId === userId
    || ids.vendorOwnerId === userId;
}
export async function isAdminUser(userId: string) {
  const { getUserRoles } = await import("@/lib/auth-guards");
  return (await getUserRoles(userId)).includes("admin");
}

/**
 * Project dispute status onto bookings.dispute_* (migration 0004 columns,
 * read by dashboard/admin analytics). dispute_opened_at is only stamped
 * on creation — later transitions must not rewrite when it was opened.
 */
export async function syncBookingDispute(
  admin: Admin,
  d: Pick<DisputeRow, "booking_id" | "status" | "subject" | "resolution">,
  opts: { created?: boolean } = {},
) {
  const now = new Date().toISOString();
  const status = normalizeDisputeStatus(d.status);
  const patch: Record<string, unknown> = {
    dispute_status: bookingDisputeProjection(status),
  };
  if (isLiveDispute(status)) {
    patch.dispute_reason = d.subject.slice(0, 500);
    patch.dispute_resolved_at = null;
    if (opts.created) {
      patch.dispute_opened_at = now;
      patch.dispute_resolution = null;
    }
  } else {
    patch.dispute_resolution = (d.resolution ?? "").slice(0, 500) || null;
    patch.dispute_resolved_at = now;
  }
  await admin.from("bookings").update(patch).eq("id", d.booking_id);
}

/** Notify both parties (never the actor) via the existing notify.ts. */
export async function notifyDisputeParties(d: DisputeRow, actorId: string) {
  const { notifyUser } = await import("@/lib/notify");
  const vars = { code: d.bookings?.booking_code, date: d.bookings?.event_date };
  const targets = new Set([d.bookings?.customer_id, d.vendors?.owner_id]);
  const st = normalizeDisputeStatus(d.status);
  const kind = ["resolved", "rejected", "closed"].includes(st)
    ? "dispute_resolved" : "dispute_updated";
  for (const uid of targets)
    if (uid && uid !== actorId)
      await notifyUser(uid, kind, vars, d.booking_id);
}
/** Notify admins of a new dispute (best-effort; user_roles lookup). */
export async function notifyAdminsOfDispute(
  admin: Admin, actorId: string, bookingId: string,
  vars: Record<string, unknown>,
) {
  try {
    const { notifyUser } = await import("@/lib/notify");
    const { data } = await admin.from("user_roles")
      .select("user_id").eq("role", "admin").limit(20);
    for (const r of data ?? [])
      if (r.user_id !== actorId)
        await notifyUser(r.user_id, "dispute_opened", vars, bookingId);
  } catch { /* best-effort */ }
}

/** Public shape: evidence as count only here; signed URLs on detail. */
export function disputeSummary(d: DisputeRow, me: string, isAdmin = false) {
  const status = normalizeDisputeStatus(d.status);
  return {
    id: d.id, bookingId: d.booking_id,
    bookingCode: d.bookings?.booking_code ?? null,
    eventDate: d.bookings?.event_date ?? null,
    bookingStatus: d.bookings?.status ?? null,
    vendorName: d.vendors?.business_name ?? "Vendor",
    vendorSlug: d.vendors?.slug ?? null,
    subject: d.subject, category: d.category, description: d.description,
    status, live: isLiveDispute(status),
    adminResponse: d.admin_response, resolution: d.resolution,
    evidenceCount: d.evidence_paths?.length ?? 0,
    openedByMe: d.opened_by === me,
    myRole: disputeRole(disputePartyIds(d), me, isAdmin),
    createdAt: d.created_at, updatedAt: d.updated_at,
    resolvedAt: d.resolved_at,
  };
}
export { LIVE_DISPUTE_STATUSES };
