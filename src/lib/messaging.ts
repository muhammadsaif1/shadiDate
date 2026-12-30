/**
 * WhatsApp Cloud API + email sender interfaces for the message_outbox worker.
 * Env-ready, NEVER sends without keys, never logs recipient/body/PII —
 * callers log only outbox id + coarse status.
 * Recipient resolution (phone/email from profile/auth) happens in the worker
 * server route at send time; outbox rows themselves store no contact data.
 */
export interface OutboundMessage {
  to: string;            // E.164 phone (WhatsApp) or email address
  template: string;      // template kind, e.g. booking_confirmed
  body: string;          // rendered text (booking code/date only, no PII)
  bodyUr?: string | null;
}
export interface SendResult { ok: boolean; providerMessageId?: string; error?: string }
export interface MessageSender {
  channel: "whatsapp" | "email";
  configured(): boolean;
  send(msg: OutboundMessage): Promise<SendResult>;
}

export const whatsappSender: MessageSender = {
  channel: "whatsapp",
  configured: () => Boolean(process.env.WHATSAPP_ACCESS_TOKEN
    && process.env.WHATSAPP_PHONE_NUMBER_ID),
  async send(msg) {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneId) return { ok: false, error: "not_configured" };
    try {
      const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp", to: msg.to, type: "text",
          text: { body: msg.bodyUr ? `${msg.body}\n${msg.bodyUr}` : msg.body },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return { ok: false, error: `whatsapp_${res.status}` };
      const data = await res.json() as { messages?: { id?: string }[] };
      return { ok: true, providerMessageId: data.messages?.[0]?.id };
    } catch { return { ok: false, error: "whatsapp_network" }; }
  },
};

export const emailSender: MessageSender = {
  channel: "email",
  configured: () => Boolean(process.env.EMAIL_API_KEY && process.env.EMAIL_FROM),
  async send(msg) {
    const key = process.env.EMAIL_API_KEY;
    const from = process.env.EMAIL_FROM;
    const base = (process.env.EMAIL_API_BASE_URL || "https://api.resend.com").replace(/\/$/, "");
    if (!key || !from) return { ok: false, error: "not_configured" };
    try {
      const res = await fetch(`${base}/emails`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from, to: [msg.to], subject: "ShadiDate Sindh — booking update",
          text: msg.bodyUr ? `${msg.body}\n${msg.bodyUr}` : msg.body,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return { ok: false, error: `email_${res.status}` };
      const data = await res.json() as { id?: string };
      return { ok: true, providerMessageId: data.id };
    } catch { return { ok: false, error: "email_network" }; }
  },
};

export function senderFor(channel: string): MessageSender | null {
  if (channel === "whatsapp") return whatsappSender;
  if (channel === "email") return emailSender;
  return null;
}
/** Exponential backoff minutes for outbox retries (cap 6h, max 5 attempts). */
export function retryDelayMinutes(attempts: number): number {
  return Math.min(360, 5 * 2 ** Math.max(0, attempts - 1));
}
export const OUTBOX_MAX_ATTEMPTS = 5;
