import { NextResponse } from "next/server";
import { lifecycleSchema } from "@/lib/validation";
import { assertSameOrigin, readJson, badRequest, unauthorized, forbidden, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { isSupabaseConfigured } from "@/lib/env";
import { refundQuote } from "@/lib/phase3-logic.mjs";
import { auditLog as audit } from "@/lib/audit";
import { notifyUser, bookingEvent } from "@/lib/notify";

/**
 * Booking lifecycle: customer cancel (refund policy), admin refund paid.
 * Disputes live in the disputes table (Phase 5): action "dispute" is
 * rejected with a pointer to POST /api/disputes, and admin
 * "resolve_dispute" delegates to the open dispute row when one exists.
 * All status writes via service role after ownership/role checks; clients
 * never update bookings directly. No demo branch: without Supabase env
 * this returns 503 rather than pretending an action happened.
 */
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  const parsed = lifecycleSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check request details");
  const { bookingId, bookingCode, action, reason } = parsed.data;
  if (!isSupabaseConfigured)
    return NextResponse.json({ error: "Bookings are not available yet" }, { status: 503 });
  const { getSessionUser, getUserRoles } = await import("@/lib/auth-guards");
  const user = await getSessionUser();
  if (!user) return unauthorized();
  if (!(await rateLimitAsync(`lifecycle:${user.id}`, 20, 60_000))) return tooMany();
  if (action === "dispute")
    return NextResponse.json({ error: "Open disputes via POST /api/disputes",
      code: "use_disputes_api" }, { status: 400 });
  try {
    const roles = await getUserRoles(user.id);
    const isAdmin = roles.includes("admin");
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    let bookingQuery = admin.from("bookings")
      .select("id,booking_code,customer_id,vendor_id,event_date,total_pkr,token_pkr,status,dispute_status,refund_pkr,refund_status,vendors(owner_id,business_name)");
    bookingQuery = bookingId ? bookingQuery.eq("id", bookingId)
      : bookingQuery.eq("booking_code", bookingCode as string);
    const { data: booking } = await bookingQuery.maybeSingle();
    if (!booking) return badRequest("Booking not found");
    const bid = booking.id;
    const vendorOwner = (booking.vendors as unknown as { owner_id: string } | null)?.owner_id;
    const isCustomer = booking.customer_id === user.id;
    const isVendor = vendorOwner === user.id;
    const vars = { code: booking.booking_code, date: booking.event_date };

    if (action === "cancel") {
      if (!isCustomer && !isVendor && !isAdmin) return forbidden();
      const by = isAdmin ? "admin" : isVendor ? "vendor" : "customer";
      const quote = refundQuote({ status: booking.status, eventDate: booking.event_date,
        tokenPkr: booking.token_pkr, cancelledBy: by });
      if (!quote.cancellable) return badRequest(quote.reason);
      const { error } = await admin.from("bookings").update({
        status: quote.refundPkr > 0 ? "refunded" : "cancelled",
        cancelled_at: new Date().toISOString(), cancelled_by: by,
        cancel_reason: reason?.slice(0, 500) ?? quote.reason,
        refund_pkr: quote.refundPkr,
        refund_status: quote.refundPkr > 0 ? "pending" : "none",
      }).eq("id", bid);
      if (error) return serverError();
      if (quote.refundPkr > 0)
        await admin.from("payments").insert({ booking_id: bid, provider: "refund",
          amount_pkr: quote.refundPkr, status: "refund_pending" });
      await admin.from("reminders").update({ status: "cancelled" }).eq("booking_id", bid);
      await bookingEvent(bid, user.id, "cancelled", `${by}: ${quote.reason}`);
      await audit(user.id, "booking.cancel", "booking", bid, { by, refundPkr: quote.refundPkr });
      await notifyUser(booking.customer_id, "booking_cancelled", { ...vars, refund: quote.refundPkr }, bid);
      await notifyUser(vendorOwner, "booking_cancelled", { ...vars, refund: quote.refundPkr }, bid);
      return NextResponse.json({ ok: true, refund: quote });
    }
    // Admin-only: resolve dispute / mark refund paid
    if (!isAdmin) return forbidden();
    if (action === "resolve_dispute") {
      // Delegate to the disputes table (source of truth since Phase 5);
      // fall back to the legacy booking columns if no dispute row exists.
      const now = new Date().toISOString();
      const { error: dispError } = await admin.from("disputes").update({
        status: "resolved", resolution: reason!.slice(0, 4000),
        resolved_at: now, updated_at: now,
      }).eq("booking_id", bid)
        .in("status", ["open", "under_review", "awaiting_user", "awaiting_vendor"]);
      // Pre-0006 the disputes table may not exist; legacy columns below
      // remain the fallback. Any other error is real and must surface.
      if (dispError && !["42P01", "PGRST205"].includes(dispError.code ?? ""))
        return serverError();
      const { error } = await admin.from("bookings").update({
        dispute_status: "resolved", dispute_resolution: reason!.slice(0, 500),
        dispute_resolved_at: now,
      }).eq("id", bid);
      if (error) return serverError();
      await bookingEvent(bid, user.id, "dispute_resolved", reason);
      await audit(user.id, "booking.dispute_resolve", "booking", bid, {});
      return NextResponse.json({ ok: true, disputeStatus: "resolved" });
    }
    const { error } = await admin.from("bookings").update({ refund_status: "paid" }).eq("id", bid);
    if (error) return serverError();
    await admin.from("payments").update({ status: "refunded" })
      .eq("booking_id", bid).eq("provider", "refund").eq("status", "refund_pending");
    await bookingEvent(bid, user.id, "refund_paid", reason);
    await audit(user.id, "booking.refund_paid", "booking", bid, {});
    return NextResponse.json({ ok: true, refundStatus: "paid" });
  } catch { return serverError(); }
}
