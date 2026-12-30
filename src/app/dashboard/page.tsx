"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import { refundQuote } from "@/lib/phase3-logic.mjs";
import { useToast } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";
import DisputeModal from "@/components/DisputeModal";
import type { MyBooking } from "@/lib/db-types";

export default function Dashboard() {
  const { toast } = useToast();
  const [bookings, setBookings] = useState<MyBooking[] | null>(null);
  const [error, setError] = useState("");
  const [cancelTarget, setCancelTarget] = useState<MyBooking | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<MyBooking | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/bookings");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "Could not load your bookings"); return; }
      setError(""); setBookings(d.bookings ?? []);
    } catch { setError("Could not load your bookings — check your connection"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function cancelBooking() {
    if (!cancelTarget || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/bookings/lifecycle", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: cancelTarget.id, action: "cancel" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.error ?? "Cancellation failed"); return; }
      toast(`Booking cancelled. Refund: ${pkr(d.refund?.refundPkr ?? 0)}`);
      setCancelTarget(null); load();
    } catch { toast("Cancellation failed — check your connection"); }
    finally { setBusy(false); }
  }
  const quote = cancelTarget ? refundQuote({
    status: cancelTarget.status, eventDate: cancelTarget.event_date,
    tokenPkr: cancelTarget.token_pkr, cancelledBy: "customer",
  }) : null;

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">My dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/verify-nic" className="card"><strong>NIC verification</strong><p className="text-sm text-muted">Required before booking</p></Link>
        <Link href="/vendors" className="card"><strong>Find vendors</strong><p className="text-sm text-muted">Search by city + date</p></Link>
        <Link href="/messages" className="card"><strong>Messages</strong><p className="text-sm text-muted">Chat with vendors</p></Link>
        <Link href="/disputes" className="card"><strong>My disputes</strong><p className="text-sm text-muted">Booking problems &amp; reviews</p></Link>
        <Link href="/planner" className="card"><strong>Wedding planner</strong><p className="text-sm text-muted">Checklist, budget, guests</p></Link>
        <Link href="/notifications" className="card"><strong>Notifications</strong><p className="text-sm text-muted">Booking &amp; reminder updates</p></Link>
        <Link href="/vendor" className="card"><strong>Vendor desk</strong><p className="text-sm text-muted">Calendar, bookings, commission</p></Link>
      </div>
      {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      <section className="card" aria-label="My bookings">
        <h2 className="mb-3 text-xl font-extrabold">My bookings &amp; contracts</h2>
        {bookings === null && !error && (
          <div className="space-y-2" aria-label="Loading bookings">
            {[1, 2].map((i) => <div key={i} className="skeleton h-16" />)}
          </div>)}
        {bookings !== null && bookings.length > 0 && (
          <div className="space-y-2">{bookings.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
              <span><strong>{b.booking_code}</strong> · {b.vendors?.business_name ?? "Vendor"} · {b.event_date}</span>
              <span>{pkr(b.total_pkr)} · token {pkr(b.token_pkr)} · <strong>{b.status}</strong>
                {b.dispute_status === "open" && <span className="chip ms-2">Dispute open</span>}</span>
              <span className="flex flex-wrap gap-2">
                <Link className="btn-ghost px-3 py-1.5" href={`/contract/${b.booking_code}`}>Contract</Link>
                {b.dispute_status === "open"
                  ? <Link className="btn-ghost px-3 py-1.5" href="/disputes">View dispute</Link>
                  : <button type="button" className="btn-ghost px-3 py-1.5"
                      onClick={() => setDisputeTarget(b)}>Dispute</button>}
                {!["completed", "cancelled", "refunded"].includes(b.status) &&
                  <button type="button" className="btn-ghost px-3 py-1.5"
                    onClick={() => setCancelTarget(b)}>Cancel</button>}
              </span>
            </div>))}</div>)}
        {bookings !== null && bookings.length === 0 && (
          <p className="text-sm text-muted">No bookings yet.{" "}
            <Link className="font-bold text-brand-700" href="/vendors">
              Find a vendor for your date →</Link></p>)}
      </section>
      <ConfirmDialog open={Boolean(cancelTarget)} danger loading={busy}
        title="Cancel this booking?"
        message={cancelTarget && quote
          ? `${cancelTarget.booking_code} with ${cancelTarget.vendors?.business_name ?? "the vendor"} on ${cancelTarget.event_date}. ${quote.cancellable ? `Refund under policy: ${pkr(quote.refundPkr)}.` : quote.reason} This cannot be undone.`
          : ""}
        confirmLabel="Yes, cancel booking"
        onConfirm={cancelBooking} onClose={() => setCancelTarget(null)} />
      {disputeTarget && (
        <DisputeModal open bookingId={disputeTarget.id}
          bookingCode={disputeTarget.booking_code}
          vendorName={disputeTarget.vendors?.business_name}
          onClose={() => setDisputeTarget(null)}
          onSubmitted={() => load()} />)}
    </div>);
}
