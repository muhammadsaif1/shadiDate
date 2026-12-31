import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, forbidden, serverError } from "@/lib/security";
import { validateDisputeInput, DISPUTE_CATEGORIES } from "@/lib/chat-logic.mjs";
import {
  disputeEligibility, LIVE_DISPUTE_STATUSES,
} from "@/lib/dispute-logic.mjs";
import { auditLog } from "@/lib/audit";
import { notifyUser, bookingEvent } from "@/lib/notify";
import {
  guardMutation, requireApiUser, adminClient,
} from "../chat/_server";
import {
  DISPUTE_SELECT, syncBookingDispute, disputeSummary, isAdminUser,
  setupMissingResponse, notifyAdminsOfDispute, type DisputeRow,
} from "./_server";

const createSchema = z.object({
  bookingId: z.string().uuid(),
  subject: z.string().max(300),
  category: z.enum(DISPUTE_CATEGORIES as [string, ...string[]]),
  description: z.string().max(8000),
});
const coded = (error: string, code: string, status: number) =>
  NextResponse.json({ error, code }, { status });

/**
 * Open a dispute on an eligible booking (customer or vendor owner; one
 * live dispute per booking). Eligible = token paid or beyond (see
 * disputeEligibility) — an unpaid enquiry has nothing to dispute yet.
 */
export async function POST(request: Request) {
  const o = guardMutation(request); if (o) return o;
  const auth = await requireApiUser("dispute-create", 10);
  if ("error" in auth) return auth.error;
  const parsed = createSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return coded("Check dispute details", "invalid_details", 400);
  const v = validateDisputeInput(parsed.data);
  if (!v.ok) return coded(v.error ?? "Check dispute details", "invalid_details", 400);
  try {
    const admin = await adminClient();
    const { data: booking, error: bookingError } = await admin.from("bookings")
      .select("id,booking_code,customer_id,vendor_id,event_date,status,vendors(owner_id,business_name)")
      .eq("id", parsed.data.bookingId).maybeSingle();
    if (bookingError) return setupMissingResponse(bookingError) ?? serverError();
    if (!booking) return coded("Booking not found", "not_found", 404);
    const vendorOwner = (booking.vendors as unknown as { owner_id: string } | null)?.owner_id;
    const { data: live, error: liveError } = await admin.from("disputes")
      .select("id,status").eq("booking_id", booking.id)
      .in("status", LIVE_DISPUTE_STATUSES).limit(1);
    if (liveError) return setupMissingResponse(liveError) ?? serverError();
    const elig = disputeEligibility({
      bookingStatus: booking.status, customerId: booking.customer_id,
      vendorOwnerId: vendorOwner, userId: auth.user.id,
      hasLiveDispute: (live ?? []).length > 0,
    });
    if (!elig.ok) {
      if (elig.code === "not_party") return forbidden();
      if (elig.code === "already_open")
        return coded("A dispute is already in progress for this booking",
          "already_open", 409);
      return coded(
        "A dispute can be opened after the token is paid "
        + "(or on a completed/cancelled booking)",
        "booking_not_eligible", 400);
    }
    const { data: dispute, error } = await admin.from("disputes").insert({
      booking_id: booking.id, opened_by: auth.user.id,
      vendor_id: booking.vendor_id, subject: v.subject,
      category: v.category, description: v.description,
    }).select("id,booking_id,status,subject,resolution").single();
    if (error || !dispute) {
      // Partial-unique-index race = someone opened one first.
      if (error?.code === "23505")
        return coded("A dispute is already in progress for this booking",
          "already_open", 409);
      return setupMissingResponse(error) ?? serverError();
    }
    await syncBookingDispute(admin, dispute, { created: true });
    await bookingEvent(booking.id, auth.user.id, "dispute_opened", v.subject);
    await auditLog(auth.user.id, "dispute.create", "dispute", dispute.id,
      { bookingId: booking.id, category: v.category, role: elig.role });
    const vars = { code: booking.booking_code, date: booking.event_date };
    await notifyUser(elig.role === "customer" ? vendorOwner : booking.customer_id,
      "dispute_opened", vars, booking.id);
    await notifyAdminsOfDispute(admin, auth.user.id, booking.id, vars);
    return NextResponse.json({ disputeId: dispute.id, status: dispute.status },
      { status: 201 });
  } catch { return serverError(); }
}

/**
 * Disputes involving me (opener / booking customer / vendor owner);
 * admins see all. Two queries merged for non-admins so a customer with
 * many bookings never loses vendor-opened disputes to a booking-id cap,
 * and unrelated users see nothing (server authz; RLS is the backstop).
 */
export async function GET() {
  const auth = await requireApiUser("dispute-list", 60);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const me = auth.user.id;
    const adminUser = await isAdminUser(me);
    let rows: DisputeRow[] = [];
    if (adminUser) {
      const { data, error } = await admin.from("disputes")
        .select(DISPUTE_SELECT)
        .order("created_at", { ascending: false }).limit(200);
      if (error) return setupMissingResponse(error) ?? serverError();
      rows = (data ?? []) as unknown as DisputeRow[];
    } else {
      const { data: myVendors } = await admin.from("vendors")
        .select("id").eq("owner_id", me);
      const vendorIds = (myVendors ?? []).map((v) => v.id);
      const clauses = [`opened_by.eq.${me}`];
      if (vendorIds.length) clauses.push(`vendor_id.in.(${vendorIds.join(",")})`);
      const mine = await admin.from("disputes").select(DISPUTE_SELECT)
        .or(clauses.join(","))
        .order("created_at", { ascending: false }).limit(200);
      if (mine.error) return setupMissingResponse(mine.error) ?? serverError();
      // Disputes on MY bookings (e.g. opened by the vendor): inner join.
      const onMyBookings = await admin.from("disputes")
        .select(DISPUTE_SELECT.replace("bookings(", "bookings!inner("))
        .eq("bookings.customer_id", me)
        .order("created_at", { ascending: false }).limit(200);
      if (onMyBookings.error)
        return setupMissingResponse(onMyBookings.error) ?? serverError();
      const byId = new Map<string, DisputeRow>();
      for (const r of [...(mine.data ?? []), ...(onMyBookings.data ?? [])])
        byId.set((r as unknown as DisputeRow).id, r as unknown as DisputeRow);
      rows = [...byId.values()]
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    return NextResponse.json({
      me, isAdmin: adminUser,
      disputes: rows.map((d) => disputeSummary(d, me, adminUser)),
    });
  } catch { return serverError(); }
}
