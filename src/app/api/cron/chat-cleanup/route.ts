import { NextResponse } from "next/server";
import { unauthorized, serverError, clientIp, cronAuthorized } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { serverEnv } from "@/lib/env";
import { deleteTempPhotos } from "../../chat/_server";

/**
 * Sweep temporary chat photos: expired (24h) ones and any left in closed
 * conversations. Deletes the storage file AND nulls the path. Secured by
 * CRON_SECRET bearer / x-cron-secret like the other cron routes.
 * Limitation: cannot recall screenshots/downloads or already-issued
 * 5-minute signed URLs — see migration 0006 header.
 */
export async function GET(request: Request) { return run(request); }
export async function POST(request: Request) { return run(request); }
async function run(request: Request) {
  if (!(await rateLimitAsync(`cron-chat-cleanup:${clientIp(request)}`, 10, 60_000)))
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  if (!cronAuthorized(request, serverEnv("CRON_SECRET"))) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const now = new Date().toISOString();
    const { data: expired } = await admin.from("chat_messages")
      .select("id,temp_photo_path").not("temp_photo_path", "is", null)
      .lt("expires_at", now).limit(500);
    const { data: closed } = await admin.from("conversations")
      .select("id").eq("status", "closed").limit(500);
    let inClosed: { id: string; temp_photo_path: string | null }[] = [];
    if (closed?.length) {
      const { data } = await admin.from("chat_messages")
        .select("id,temp_photo_path").not("temp_photo_path", "is", null)
        .in("conversation_id", closed.map((c) => c.id)).limit(500);
      inClosed = data ?? [];
    }
    const byId = new Map<string, { id: string; temp_photo_path: string | null }>();
    for (const r of [...(expired ?? []), ...inClosed]) byId.set(r.id, r);
    const deleted = await deleteTempPhotos(admin, [...byId.values()]);
    return NextResponse.json({ ok: true, candidates: byId.size, deleted });
  } catch { return serverError(); }
}
