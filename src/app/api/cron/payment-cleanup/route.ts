import { NextResponse } from "next/server";
import { unauthorized, serverError, clientIp, cronAuthorized } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { serverEnv } from "@/lib/env";
import { adminClient, dbErrorResponse, deleteScreenshots } from "../../payments/_server";

/**
 * Daily payment cleanup (Vercel cron, see vercel.json):
 * 1. Expire pending payment submissions past their 14-day window.
 * 2. Expire pending premium requests past their window.
 * 3. Delete temporary screenshots that are expired or belong to decided
 *    (verified/rejected/cancelled/expired) submissions — file + path.
 * Secured by CRON_SECRET bearer / x-cron-secret like the other crons.
 * Fails gracefully (200, skipped) while migration 0007 is not run yet.
 */
export async function GET(request: Request) { return run(request); }
export async function POST(request: Request) { return run(request); }

async function run(request: Request) {
  if (!(await rateLimitAsync(`cron-payment-cleanup:${clientIp(request)}`, 10, 60_000)))
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  if (!cronAuthorized(request, serverEnv("CRON_SECRET"))) return unauthorized();
  try {
    const admin = await adminClient();
    const now = new Date().toISOString();

    const { data: expiredSubs, error } = await admin
      .from("payment_submissions")
      .select("id,screenshot_path,premium_request_id")
      .eq("status", "pending").lt("expires_at", now).limit(500);
    if (error) {
      if (dbErrorResponse(error))
        return NextResponse.json({ ok: true, skipped: "migration_required" });
      return serverError();
    }
    let expiredSubmissions = 0;
    if (expiredSubs?.length) {
      const { error: updError } = await admin.from("payment_submissions")
        .update({ status: "expired", updated_at: now })
        .in("id", expiredSubs.map((s: { id: string }) => s.id))
        .eq("status", "pending");
      if (!updError) expiredSubmissions = expiredSubs.length;
    }

    const { data: expiredReqs } = await admin.from("premium_requests")
      .select("id").eq("status", "pending").lt("expires_at", now).limit(500);
    let expiredRequests = 0;
    if (expiredReqs?.length) {
      const { error: updError } = await admin.from("premium_requests")
        .update({ status: "expired", updated_at: now })
        .in("id", expiredReqs.map((r: { id: string }) => r.id))
        .eq("status", "pending");
      if (!updError) expiredRequests = expiredReqs.length;
    }

    // Screenshots: decided submissions or past screenshot expiry.
    const { data: decided } = await admin.from("payment_submissions")
      .select("id,screenshot_path").not("screenshot_path", "is", null)
      .in("status", ["verified", "rejected", "cancelled", "expired"]).limit(500);
    const { data: staleShots } = await admin.from("payment_submissions")
      .select("id,screenshot_path").not("screenshot_path", "is", null)
      .lt("screenshot_expires_at", now).limit(500);
    const byId = new Map<string, { id: string; screenshot_path: string | null }>();
    for (const r of [...(decided ?? []), ...(staleShots ?? []),
      ...(expiredSubs ?? [])]) byId.set(r.id, r);
    const screenshotsDeleted = await deleteScreenshots(admin, [...byId.values()]);

    return NextResponse.json({
      ok: true, expiredSubmissions, expiredRequests, screenshotsDeleted });
  } catch { return serverError(); }
}
