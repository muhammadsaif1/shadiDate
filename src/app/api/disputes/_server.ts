import { bookingDisputeStatus, isOpenDispute } from "@/lib/chat-logic.mjs";
import type { Admin } from "../chat/_server";

/** Dispute row + party resolution shared by /api/disputes/** routes. */
export interface DisputeRow {
  id: string; booking_id: string; opened_by: string; vendor_id: string;
  subject: string; category: string; description: string; status: string;
  admin_response: string | null; resolution: string | null;
  evidence_paths: string[]; created_at: string; updated_at: string;
  resolved_at: string | null;
  bookings?: { booking_code: string; event_date: string; customer_id: string } | null;
  vendors?: { business_name: string; owner_id: string; slug: string } | null;
}
export const DISPUTE_SELECT =
  "id,booking_id,opened_by,vendor_id,subject,category,description,status," +
  "admin_response,resolution,evidence_paths,created_at,updated_at,resolved_at," +
  "bookings(booking_code,event_date,customer_id),vendors(business_name,owner_id,slug)";

export async function getDispute(admin: Admin, id: string) {
  const { data } = await admin.from("disputes").select(DISPUTE_SELECT)
    .eq("id", id).maybeSingle();
  return (data ?? null) as unknown as DisputeRow | null;
}
/** Parties: opener, booking customer, vendor owner. Admin handled separately. */
export function isDisputeParty(d: DisputeRow, userId: string) {
  return d.opened_by === userId
    || d.bookings?.customer_id === userId
    || d.vendors?.owner_id === userId;
}
export async function isAdminUser(userId: string) {
  const { getUserRoles } = await import("@/lib/auth-guards");
  return (await getUserRoles(userId)).includes("admin");
}

/** Project dispute status onto bookings.dispute_* (migration 0004 columns). */
export async function syncBookingDispute(
  admin: Admin, d: Pick<DisputeRow, "booking_id" | "status" | "subject" | "resolution">,
) {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    dispute_status: bookingDisputeStatus(d.status),
  };
  if (isOpenDispute(d.status)) {
    patch.dispute_reason = d.subject.slice(0, 500);
    patch.dispute_opened_at = now;
    patch.dispute_resolved_at = null;
    patch.dispute_resolution = null;
  } else {
    patch.dispute_resolution = (d.resolution ?? "").slice(0, 500) || null;
    patch.dispute_resolved_at = now;
  }
  await admin.from("bookings").update(patch).eq("id", d.booking_id);
}

/** Public shape: evidence as count only here; signed URLs on detail. */
export function disputeSummary(d: DisputeRow, me: string) {
  return {
    id: d.id, bookingId: d.booking_id,
    bookingCode: d.bookings?.booking_code ?? null,
    eventDate: d.bookings?.event_date ?? null,
    vendorName: d.vendors?.business_name ?? "Vendor",
    subject: d.subject, category: d.category, description: d.description,
    status: d.status, adminResponse: d.admin_response,
    resolution: d.resolution, evidenceCount: d.evidence_paths?.length ?? 0,
    openedByMe: d.opened_by === me,
    createdAt: d.created_at, updatedAt: d.updated_at, resolvedAt: d.resolved_at,
  };
}
