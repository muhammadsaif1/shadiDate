"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { pkr } from "@/lib/format";
import type { VendorBookingRow } from "@/lib/db-types";
interface VendorBookingsData { live?: boolean; bookings?: VendorBookingRow[];
  summary?: { tokenCollectedPkr: number; commissionPkr: number; pending: number } }
/** Vendor desk: bookings, confirm/decline, token + commission summary. */
export default function VendorBookings() {
  const [data, setData] = useState<VendorBookingsData | null>(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const res = await fetch("/api/vendor/bookings");
    setData(await res.json().catch(() => null));
  }, []);
  useEffect(() => { load(); }, [load]);
  async function act(bookingId: string, action: string) {
    const res = await fetch("/api/vendor/bookings", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId, action }) });
    const d = await res.json().catch(() => ({}));
    setMsg(res.ok ? `Booking ${action} done.` : d.error ?? "Action failed");
    await load();
  }
  if (!data) return <section className="card">Loading bookings…</section>;
  return (
    <section className="card space-y-3" aria-label="Vendor bookings">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-extrabold">Bookings, token &amp; commission</h2><Link className="btn-ghost px-3 py-1.5" href="/vendor/payouts">Earnings statement</Link></div>
      {data.live === false && <p className="alert-warning">Bookings are unavailable until the database is connected.</p>}
      {data.live !== false && !(data.bookings?.length) && <p className="text-sm text-muted">No bookings yet. New token bookings will appear here.</p>}
      {data.summary && (
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl bg-brand-50 p-3 dark:bg-brand-800">Token collected<br /><strong>{pkr(data.summary.tokenCollectedPkr)}</strong></div>
          <div className="rounded-xl bg-brand-50 p-3 dark:bg-brand-800">Commission earned<br /><strong>{pkr(data.summary.commissionPkr)}</strong></div>
          <div className="rounded-xl bg-brand-50 p-3 dark:bg-brand-800">Awaiting token<br /><strong>{data.summary.pending}</strong></div>
        </div>)}
      {msg && <p className="text-sm font-semibold">{msg}</p>}
      <div className="space-y-2">
        {(data.bookings ?? []).map((b) => (
          <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
            <span><strong>{b.booking_code}</strong> · {b.event_date} · {b.guest_count ?? "—"} guests</span>
            <span>{pkr(b.total_pkr)} · token {pkr(b.token_pkr)} · <strong>{b.status}</strong></span>
            <span className="flex gap-2">
              {b.status === "token_paid" && <button className="btn px-3 py-1.5" onClick={() => act(b.id, "confirm")}>Confirm</button>}
              {b.status === "confirmed" && <button className="btn px-3 py-1.5" onClick={() => act(b.id, "complete")}>Complete</button>}
              {["token_pending","enquiry"].includes(b.status) &&
                <button className="btn-ghost px-3 py-1.5" onClick={() => act(b.id, "decline")}>Decline</button>}
            </span>
          </div>))}
        {!(data.bookings ?? []).length && <p className="text-sm text-muted">No bookings yet.</p>}
      </div>
    </section>);
}
