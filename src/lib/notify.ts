import { notificationFor } from "@/lib/phase3-logic.mjs";
/**
 * Best-effort in-app notification + queued WhatsApp/email outbox rows.
 * Never throws (booking flow must not break), never sends anything yet —
 * sending is connected at the end with WhatsApp/email providers.
 * No CNIC/phone/email values are stored in bodies — booking code/date only.
 */
export async function notifyUser(
  userId: string | null | undefined, kind: string,
  vars: Record<string, unknown> = {}, bookingId?: string,
) {
  if (!userId) return;
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const n = notificationFor(kind, vars);
    await admin.from("notifications").insert({
      user_id: userId, kind, title: n.title, body: n.title, body_ur: n.bodyUr,
      booking_id: bookingId ?? null,
    });
    await admin.from("message_outbox").insert([
      { user_id: userId, booking_id: bookingId ?? null, channel: "whatsapp",
        template: kind, body: n.title, body_ur: n.bodyUr, status: "queued" },
      { user_id: userId, booking_id: bookingId ?? null, channel: "email",
        template: kind, body: n.title, body_ur: n.bodyUr, status: "queued" },
    ]);
  } catch { /* tables may not exist pre-migration; notification is best-effort */ }
}
export async function bookingEvent(
  bookingId: string, actorId: string | null, event: string, note?: string,
) {
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    await createAdminClient().from("booking_events")
      .insert({ booking_id: bookingId, actor_id: actorId, event, note: note?.slice(0, 500) ?? null });
  } catch { /* best-effort */ }
}
