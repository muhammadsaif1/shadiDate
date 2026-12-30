/** Payment provider interface. Manual verification now; gateway-ready later. */
export type PaymentMethod = "easypaisa" | "jazzcash" | "bank" | "gateway";
export interface PaymentIntent { provider: PaymentMethod; amountPkr: number; status: "pending_verification" | "pending_gateway" | "verified" | "rejected"; instructions: string }
export function createPaymentIntent(method: PaymentMethod, amountPkr: number): PaymentIntent {
  if (method === "gateway") return { provider: method, amountPkr, status: "pending_gateway",
    instructions: "Gateway checkout is not enabled yet — use Easypaisa, JazzCash or bank transfer." };
  const label = method === "easypaisa" ? "Easypaisa" : method === "jazzcash" ? "JazzCash" : "bank transfer";
  return { provider: method, amountPkr, status: "pending_verification",
    instructions: `Pay the token via ${label} to the account shown at checkout, then submit your transaction reference. Admin verifies before the date locks.` };
}
export function bookingCode(): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `SD-${rand}`;
}
export function reminderDates(eventDate: string): { kind: string; remindOn: string }[] {
  const base = new Date(eventDate + "T00:00:00Z");
  const shift = (days: number) => { const t = new Date(base); t.setUTCDate(t.getUTCDate() - days); return t.toISOString().slice(0, 10); };
  return [
    { kind: "balance_due", remindOn: shift(14) },
    { kind: "guest_count_confirm", remindOn: shift(7) },
    { kind: "vendor_arrival", remindOn: shift(1) },
    { kind: "event_day", remindOn: eventDate },
  ];
}
