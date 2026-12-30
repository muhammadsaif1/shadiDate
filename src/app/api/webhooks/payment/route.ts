import { NextResponse } from "next/server";
import { verifyWebhook } from "@/lib/webhook.mjs";
import { rateLimitAsync } from "@/lib/rate-limit";
import { clientIp } from "@/lib/security";

/**
 * Payment-gateway webhook (skeleton, env-ready).
 * - HMAC-SHA256 signature over `${timestamp}.${rawBody}`, timing-safe,
 *   5-minute replay window (src/lib/webhook.mjs, unit-tested).
 * - Idempotency: webhook_events unique(provider,event_id); a replayed
 *   event returns 200 {duplicate:true} and is never processed twice.
 * - Fails closed (503) until PAYMENT_WEBHOOK_SECRET is configured.
 * - Payload is stored for audit but never logged; no PII in responses.
 * Provider-specific event mapping (mark payment verified etc.) plugs into
 * processEvent() when the gateway is chosen at connection time.
 */
export async function POST(request: Request) {
  if (!(await rateLimitAsync(`webhook:${clientIp(request)}`, 60, 60_000)))
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const secret = process.env.PAYMENT_WEBHOOK_SECRET ?? "";
  if (!secret)
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  const rawBody = await request.text();
  const verdict = verifyWebhook({
    rawBody,
    signatureHeader: request.headers.get("x-webhook-signature") ?? "",
    secret,
  });
  if (!verdict.ok)
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  let event: { id?: string; type?: string };
  try { event = JSON.parse(rawBody); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!event.id || !event.type)
    return NextResponse.json({ error: "Missing event id/type" }, { status: 400 });
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const { error } = await admin.from("webhook_events").insert({
      provider: process.env.PAYMENT_WEBHOOK_PROVIDER || "gateway",
      event_id: String(event.id).slice(0, 200),
      event_type: String(event.type).slice(0, 120),
      payload: event, status: "received",
    });
    if (error) {
      // Unique violation = replay/duplicate delivery: ack, do not reprocess.
      if (error.code === "23505")
        return NextResponse.json({ ok: true, duplicate: true });
      return NextResponse.json({ error: "Storage failed" }, { status: 500 });
    }
    // TODO(connection): map provider events -> payments/bookings transitions
    // here, then mark webhook_events processed. Until then: received + ack.
    return NextResponse.json({ ok: true, received: true });
  } catch {
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
