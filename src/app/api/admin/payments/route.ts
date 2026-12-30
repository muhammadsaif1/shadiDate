import { NextResponse } from "next/server";
import { paymentDecisionSchema } from "@/lib/validation";
import { assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getAdminUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";
import { reminderDates } from "@/lib/payments";
import { notifyUser, bookingEvent } from "@/lib/notify";
import type { BookingRow } from "@/lib/db-types";
type PaymentBooking = Pick<BookingRow, "id" | "booking_code" | "customer_id" | "event_date" | "total_pkr" | "token_pkr" | "status">;

/** Admin token verification: verify -> booking token_paid + contract issued. */
export async function GET() {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();
  const { data } = await admin.from("payments")
    .select("id,provider,provider_ref,amount_pkr,status,created_at,bookings(id,booking_code,event_date,total_pkr,token_pkr,status,vendors(business_name,contact_phone,whatsapp))")
    .eq("status", "pending").order("created_at").limit(100);
  return NextResponse.json({ payments: data ?? [] });
}
export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-pay:${adminUser.id}`, 60, 60_000))) return tooMany();
  const parsed = paymentDecisionSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest();
  const { paymentId, decision } = parsed.data;
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const { data: payment } = await admin.from("payments")
      .select("id,booking_id,amount_pkr,status,bookings(id,booking_code,customer_id,event_date,total_pkr,token_pkr,status)")
      .eq("id", paymentId).maybeSingle();
    if (!payment || payment.status !== "pending") return badRequest("Payment is not pending");
    const booking = payment.bookings as unknown as PaymentBooking | null;
    if (!booking) return badRequest("Booking not found");
    if (decision === "reject") {
      await admin.from("payments").update({ status: "rejected", verified_by: adminUser.id, verified_at: new Date().toISOString() }).eq("id", paymentId);
      await audit(adminUser.id, "payment.reject", "payment", paymentId, {});
      return NextResponse.json({ ok: true, status: "rejected" });
    }
    if (payment.amount_pkr < booking.token_pkr) return badRequest("Payment is less than token amount");
    await admin.from("payments").update({ status: "verified", verified_by: adminUser.id, verified_at: new Date().toISOString() }).eq("id", paymentId);
    const { error: bErr } = await admin.from("bookings").update({ status: "token_paid" }).eq("id", booking.id);
    if (bErr) return badRequest("Date was just locked by another booking — refund this token");
    await admin.from("contracts").upsert({
      booking_id: booking.id, contract_code: `CT-${booking.booking_code}`,
      terms_snapshot: { totalPkr: booking.total_pkr, tokenPkr: booking.token_pkr,
        balancePkr: booking.total_pkr - booking.token_pkr, eventDate: booking.event_date,
        cancellation: "Token refundable until 30 days before event minus processing; after that vendor policy applies." },
    }, { onConflict: "booking_id" });
    await admin.from("reminders").insert(reminderDates(booking.event_date).map((r) => ({
      booking_id: booking.id, kind: r.kind, remind_on: r.remindOn, channel: "whatsapp", status: "scheduled",
    })));
    await audit(adminUser.id, "payment.verify", "payment", paymentId, { booking: booking.booking_code });
    await bookingEvent(booking.id, adminUser.id, "token_verified");
    await notifyUser(booking.customer_id, "token_verified", { code: booking.booking_code, date: booking.event_date }, booking.id);
    return NextResponse.json({ ok: true, status: "token_paid", contractCode: `CT-${booking.booking_code}` });
  } catch { return serverError(); }
}
