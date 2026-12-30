import { NextResponse } from "next/server";
import { unauthorized, serverError, cronAuthorized } from "@/lib/security";
import { senderFor, retryDelayMinutes, OUTBOX_MAX_ATTEMPTS } from "@/lib/messaging";
import type { MessageOutboxRow } from "@/lib/db-types";

/**
 * Message outbox worker (secured cron). Sends queued WhatsApp/email rows
 * ONLY when provider keys are configured; otherwise reports queued counts
 * and sends nothing. Recipients are resolved at send time from profile
 * phone / auth email — outbox rows store no contact data, logs carry no PII.
 * Retries with exponential backoff, max attempts, then status=failed.
 */
export async function GET(request: Request) { return run(request); }
export async function POST(request: Request) { return run(request); }

async function run(request: Request) {
  if (!cronAuthorized(request, process.env.CRON_SECRET ?? "")) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const now = new Date().toISOString();
    const { data } = await admin.from("message_outbox")
      .select("*").in("status", ["queued", "failed"])
      .lt("attempts", OUTBOX_MAX_ATTEMPTS)
      .or(`next_attempt_at.is.null,next_attempt_at.lte.${now}`)
      .order("created_at").limit(50);
    const rows = (data ?? []) as unknown as MessageOutboxRow[];
    let sent = 0, failed = 0, skipped = 0;
    for (const row of rows) {
      const sender = senderFor(row.channel);
      if (!sender?.configured() || !row.user_id) { skipped++; continue; }
      // Resolve recipient server-side only.
      let to = "";
      if (row.channel === "whatsapp") {
        const { data: profile } = await admin.from("profiles")
          .select("phone").eq("id", row.user_id).maybeSingle();
        to = (profile?.phone ?? "").replace(/[^0-9]/g, "");
        if (to.startsWith("0")) to = `92${to.slice(1)}`;
      } else {
        const { data: authUser } = await admin.auth.admin.getUserById(row.user_id);
        to = authUser?.user?.email ?? "";
      }
      if (!to) { skipped++; continue; }
      await admin.from("message_outbox")
        .update({ status: "sending" }).eq("id", row.id).eq("status", row.status);
      const result = await sender.send({ to, template: row.template,
        body: row.body, bodyUr: row.body_ur });
      if (result.ok) {
        sent++;
        await admin.from("message_outbox").update({
          status: "sent", sent_at: new Date().toISOString(),
          provider_message_id: result.providerMessageId ?? null,
          attempts: row.attempts + 1, last_error: null,
        }).eq("id", row.id);
      } else {
        failed++;
        const attempts = row.attempts + 1;
        await admin.from("message_outbox").update({
          status: attempts >= OUTBOX_MAX_ATTEMPTS ? "failed" : "queued",
          attempts, last_error: result.error ?? "send_failed",
          next_attempt_at: new Date(Date.now()
            + retryDelayMinutes(attempts) * 60_000).toISOString(),
        }).eq("id", row.id);
      }
    }
    return NextResponse.json({ ok: true, considered: rows.length, sent, failed,
      skippedNotConfigured: skipped,
      note: skipped && !sent ? "Providers not configured — nothing sent." : undefined });
  } catch { return serverError(); }
}
