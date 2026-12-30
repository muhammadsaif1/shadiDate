import { NextResponse } from "next/server";
import { unauthorized, serverError, clientIp, cronAuthorized } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { serverEnv } from "@/lib/env";
import { notifyUser, bookingEvent } from "@/lib/notify";

/** Expire unpaid 48h date-holds. Secured by x-cron-secret (timing-safe compare). */
export async function GET(request: Request) { return run(request); }
export async function POST(request: Request) { return run(request); }
async function run(request: Request) {
  if (!(await rateLimitAsync(`cron-holds:${clientIp(request)}`, 10, 60_000)))
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  if (!cronAuthorized(request, serverEnv("CRON_SECRET")))
    return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const { data: expired } = await admin.from("bookings")
      .select("id,booking_code,customer_id,event_date")
      .in("status", ["enquiry", "token_pending"])
      .lt("hold_expires_at", new Date().toISOString()).limit(200);
    let count = 0;
    for (const b of expired ?? []) {
      const { error } = await admin.from("bookings").update({
        status: "cancelled", cancelled_at: new Date().toISOString(),
        cancelled_by: "system", cancel_reason: "hold_expired",
      }).eq("id", b.id).in("status", ["enquiry", "token_pending"]);
      if (!error) {
        count++;
        await bookingEvent(b.id, null, "hold_expired");
        await notifyUser(b.customer_id, "hold_expiring",
          { code: b.booking_code, date: b.event_date }, b.id);
      }
    }
    return NextResponse.json({ ok: true, expired: count });
  } catch { return serverError(); }
}
