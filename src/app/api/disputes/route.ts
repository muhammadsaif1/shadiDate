import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, badRequest, forbidden, serverError } from "@/lib/security";
import { validateDisputeInput, DISPUTE_CATEGORIES } from "@/lib/chat-logic.mjs";
import { auditLog } from "@/lib/audit";
import { notifyUser, bookingEvent } from "@/lib/notify";
import {
  guardMutation, requireApiUser, adminClient, conflict,
} from "../chat/_server";
import {
  DISPUTE_SELECT, syncBookingDispute, disputeSummary, isAdminUser,
  type DisputeRow,
} from "./_server";

const createSchema = z.object({
  bookingId: z.string().uuid(),
  subject: z.string().max(300),
  category: z.enum(DISPUTE_CATEGORIES as [string, ...string[]]),
  description: z.string().max(8000),
});

/** Open a dispute on my booking (customer or vendor owner; one open per booking). */
export async function POST(request: Request) {
  const o = guardMutation(request); if (o) return o;
  const auth = await requireApiUser("dispute-create", 10);
  if ("error" in auth) return auth.error;
  const parsed = createSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check dispute details");
  const v = validateDisputeInput(parsed.data);
  if (!v.ok) return badRequest(v.error);
  try {
    const admin = await adminClient();
    const { data: booking } = await admin.from("bookings")
      .select("id,booking_code,customer_id,vendor_id,event_date,vendors(owner_id,business_name)")
      .eq("id", parsed.data.bookingId).maybeSingle();
    if (!booking) return badRequest("Booking not found");
    const vendorOwner = (booking.vendors as unknown as { owner_id: string } | null)?.owner_id;
    const isCustomer = booking.customer_id === auth.user.id;
    const isVendor = vendorOwner === auth.user.id;
    if (!isCustomer && !isVendor) return forbidden();
    const { data: open } = await admin.from("disputes").select("id")
      .eq("booking_id", booking.id).in("status", ["open", "under_review"])
      .maybeSingle();
    if (open) return conflict("A dispute is already open for this booking");
    const { data: dispute, error } = await admin.from("disputes").insert({
      booking_id: booking.id, opened_by: auth.user.id,
      vendor_id: booking.vendor_id, subject: v.subject,
      category: v.category, description: v.description,
    }).select("id,booking_id,status,subject,resolution").single();
    if (error || !dispute) {
      // Partial-unique-index race = someone opened one first.
      if (error?.code === "23505")
        return conflict("A dispute is already open for this booking");
      return serverError();
    }
    await syncBookingDispute(admin, dispute);
    await bookingEvent(booking.id, auth.user.id, "dispute_opened", v.subject);
    await auditLog(auth.user.id, "dispute.create", "dispute", dispute.id,
      { bookingId: booking.id, category: v.category });
    await notifyUser(isCustomer ? vendorOwner : booking.customer_id,
      "dispute_opened", { code: booking.booking_code, date: booking.event_date },
      booking.id);
    return NextResponse.json({ disputeId: dispute.id, status: dispute.status },
      { status: 201 });
  } catch { return serverError(); }
}

/** Disputes involving me (opener/customer/vendor owner); admins see all. */
export async function GET() {
  const auth = await requireApiUser("dispute-list", 60);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const me = auth.user.id;
    let q = admin.from("disputes").select(DISPUTE_SELECT)
      .order("created_at", { ascending: false }).limit(100);
    if (!(await isAdminUser(me))) {
      const { data: myVendors } = await admin.from("vendors")
        .select("id").eq("owner_id", me);
      const vendorIds = (myVendors ?? []).map((v) => v.id);
      const { data: myBookings } = await admin.from("bookings")
        .select("id").eq("customer_id", me).limit(200);
      const bookingIds = (myBookings ?? []).map((b) => b.id);
      const clauses = [`opened_by.eq.${me}`];
      if (vendorIds.length) clauses.push(`vendor_id.in.(${vendorIds.join(",")})`);
      if (bookingIds.length) clauses.push(`booking_id.in.(${bookingIds.join(",")})`);
      q = q.or(clauses.join(","));
    }
    const { data, error } = await q;
    if (error) return serverError();
    return NextResponse.json({
      me,
      disputes: ((data ?? []) as unknown as DisputeRow[])
        .map((d) => disputeSummary(d, me)),
    });
  } catch { return serverError(); }
}
