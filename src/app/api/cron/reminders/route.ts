import { NextResponse } from "next/server";
import { unauthorized, serverError, cronAuthorized } from "@/lib/security";
/** Secured cron: marks due reminders as queued. WhatsApp/email sending plugs in
 *  here at connection time. Requires CRON_SECRET header; never public. */
export async function GET(request: Request) { return run(request); }
export async function POST(request: Request) { return run(request); }
async function run(request: Request) {
  if (!cronAuthorized(request, process.env.CRON_SECRET ?? "")) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const today = new Date().toISOString().slice(0, 10);
    const { data: due } = await admin.from("reminders")
      .select("id,booking_id,kind,channel").eq("status", "scheduled").lte("remind_on", today).limit(200);
    const ids = (due ?? []).map((r: { id: string }) => r.id);
    if (ids.length) await admin.from("reminders")
      .update({ status: "queued", queued_at: new Date().toISOString() }).in("id", ids);
    return NextResponse.json({ ok: true, queued: ids.length,
      note: "Queued only — WhatsApp/email sender connects at the end." });
  } catch { return serverError(); }
}
