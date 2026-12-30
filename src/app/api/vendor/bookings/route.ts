import { NextResponse } from "next/server";
import { bookingActionSchema } from "@/lib/validation";
import { assertSameOrigin, readJson, badRequest, unauthorized, forbidden, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { isSupabaseConfigured } from "@/lib/env";
import { auditLog as audit } from "@/lib/audit";
import { notifyUser, bookingEvent } from "@/lib/notify";
import type { VendorBookingRow } from "@/lib/db-types";

/** Vendor desk bookings: list own vendors' bookings + confirm/decline/complete. */
async function ctx() {
  if (!isSupabaseConfigured) return null;
  const { getSessionUser } = await import("@/lib/auth-guards");
  const user = await getSessionUser();
  if (!user) return null;
  const { createClient } = await import("@/lib/supabase/server");
  return { user, supabase: await createClient() };
}
export async function GET() {
  const c = await ctx();
  if (!c) return NextResponse.json({ bookings: [], live: isSupabaseConfigured }, { status: isSupabaseConfigured ? 401 : 503 });
  const { data: mine } = await c.supabase.from("vendors").select("id,business_name").eq("owner_id", c.user.id);
  const ids = (mine ?? []).map((v: { id: string }) => v.id);
  if (!ids.length) return NextResponse.json({ bookings: [], summary: { tokenCollectedPkr: 0, commissionPkr: 0 } });
  const { data } = await c.supabase.from("bookings")
    .select("id,booking_code,event_date,guest_count,total_pkr,token_pkr,commission_pkr,status,vendor_id,created_at")
    .in("vendor_id", ids).order("event_date").limit(100);
  const bookings = (data ?? []) as unknown as VendorBookingRow[];
  const paid = bookings.filter((b) => ["token_paid","confirmed","completed"].includes(b.status));
  return NextResponse.json({ bookings, vendors: mine, summary: {
    tokenCollectedPkr: paid.reduce((s, b) => s + b.token_pkr, 0),
    commissionPkr: paid.reduce((s, b) => s + b.commission_pkr, 0),
    pending: bookings.filter((b) => b.status === "token_pending").length,
  }});
}
export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const c = await ctx();
  if (!c) return unauthorized();
  if (!(await rateLimitAsync(`vendor-booking:${c.user.id}`, 30, 60_000))) return tooMany();
  const parsed = bookingActionSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest();
  const { bookingId, action } = parsed.data;
  const { data: booking } = await c.supabase.from("bookings")
    .select("id,booking_code,customer_id,event_date,status,vendor_id,vendors(owner_id)").eq("id", bookingId).maybeSingle();
  const ownerId = (booking?.vendors as unknown as { owner_id: string } | null)?.owner_id;
  if (!booking || ownerId !== c.user.id) return forbidden();
  const transitions: Record<string, { from: string[]; to: string }> = {
    confirm: { from: ["token_paid"], to: "confirmed" },
    decline: { from: ["token_pending", "enquiry"], to: "cancelled" },
    complete: { from: ["confirmed"], to: "completed" },
    cancel: { from: ["token_pending", "enquiry"], to: "cancelled" },
  };
  const t = transitions[action];
  if (!t.from.includes(booking.status))
    return badRequest(`Cannot ${action} a booking in status ${booking.status}`);
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const { error } = await admin.from("bookings").update({ status: t.to }).eq("id", bookingId);
    if (error) return serverError();
  } catch { return serverError(); }
  await audit(c.user.id, `booking.${action}`, "booking", bookingId, {});
  await bookingEvent(bookingId, c.user.id, action);
  if (action === "confirm") await notifyUser(booking.customer_id, "booking_confirmed",
    { code: booking.booking_code, date: booking.event_date }, bookingId);
  return NextResponse.json({ ok: true, status: t.to });
}
