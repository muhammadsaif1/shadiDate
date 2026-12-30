/**
 * Payment-gateway webhook verification (server-only; imports node:crypto,
 * never import from client components).
 *
 * Generic HMAC-SHA256 scheme, gateway-agnostic until a provider is chosen:
 *   header:  x-webhook-signature: t=<unix-seconds>,v1=<hex hmac>
 *   signed:  `${t}.${rawBody}` with PAYMENT_WEBHOOK_SECRET
 * Replay protection: timestamp tolerance window + caller must persist the
 * event id (webhook_events.event_id unique) and reject duplicates.
 * Timing-safe compare; empty secret always fails closed.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export function signWebhook(rawBody, secret, timestampSec) {
  const t = timestampSec ?? Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return `t=${t},v1=${sig}`;
}

export function parseSignatureHeader(header) {
  const out = {};
  for (const part of String(header ?? "").split(",")) {
    const [k, v] = part.split("=", 2).map((s) => s?.trim());
    if (k && v) out[k] = v;
  }
  return out;
}

/**
 * @param {{ rawBody?: string, signatureHeader?: string, secret?: string,
 *   toleranceSec?: number, nowSec?: number }} opts
 * verifyWebhook({ rawBody, signatureHeader, secret, toleranceSec, nowSec })
 * -> { ok:true, timestamp } | { ok:false, reason }
 * Reasons are coarse on purpose (no oracle for attackers).
 */
export function verifyWebhook({ rawBody, signatureHeader, secret,
  toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  if (!secret) return { ok: false, reason: "not_configured" };
  if (typeof rawBody !== "string" || rawBody.length > 65_536)
    return { ok: false, reason: "bad_body" };
  const { t, v1 } = parseSignatureHeader(signatureHeader);
  const ts = Number(t);
  if (!Number.isFinite(ts) || !v1 || !/^[0-9a-f]+$/i.test(v1))
    return { ok: false, reason: "bad_signature" };
  if (Math.abs(nowSec - ts) > toleranceSec) return { ok: false, reason: "stale" };
  const expected = createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest();
  let given;
  try { given = Buffer.from(v1, "hex"); } catch { return { ok: false, reason: "bad_signature" }; }
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return { ok: false, reason: "bad_signature" };
  return { ok: true, timestamp: ts };
}
