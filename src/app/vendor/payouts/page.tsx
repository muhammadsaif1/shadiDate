"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import type { PayoutStatement } from "@/lib/db-types";

/** Vendor earnings & payout statement — live own bookings only. */
export default function PayoutsPage() {
  const [statement, setStatement] = useState<PayoutStatement | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/vendor/payouts")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "Login as a vendor to see your payouts.");
        if (!d.statement)
          throw new Error("Payouts are unavailable until the database is connected.");
        setStatement(d.statement);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load payouts"));
  }, []);

  if (error) return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Earnings &amp; payouts</h1>
      <p role="alert" className="card text-sm font-semibold">{error}</p>
      <Link className="btn-ghost" href="/vendor">← Vendor desk</Link>
    </div>
  );
  if (!statement) return <div className="skeleton h-64" aria-busy="true" aria-label="Loading statement" />;
  const t = statement.totals;
  const cards: [string, number][] = [
    ["Gross bookings", t.grossPkr], ["Token collected", t.tokenCollectedPkr],
    ["Platform commission", t.commissionPkr], ["Your net (after commission)", t.vendorNetPkr],
    ["Balance families still owe", t.balanceDuePkr], ["Payout due to you", t.payoutDuePkr],
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">Earnings &amp; payouts</h1>
        <Link className="btn-ghost" href="/vendor">← Vendor desk</Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, v]) => (
          <div key={label} className="card"><p className="text-sm text-muted">{label}</p>
            <strong className="text-2xl">{pkr(v)}</strong></div>))}
      </div>
      <section className="card overflow-x-auto" aria-label="Payout rows">
        <h2 className="mb-3 text-xl font-extrabold">Bookings statement</h2>
        {!statement.rows.length && <p className="text-sm text-muted">No paid bookings yet. Token-paid bookings will appear here with commission and payout due.</p>}
        {statement.rows.length > 0 && (
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead><tr className="border-b border-line text-muted">
              <th className="py-2 pe-3">Booking</th><th className="py-2 pe-3">Date</th>
              <th className="py-2 pe-3">Status</th><th className="py-2 pe-3">Total</th>
              <th className="py-2 pe-3">Token</th><th className="py-2 pe-3">Commission</th>
              <th className="py-2">Payout due</th></tr></thead>
            <tbody>{statement.rows.map((r) => (
              <tr key={r.code} className="border-b border-line/60">
                <td className="py-2 pe-3 font-bold">{r.code}</td><td className="py-2 pe-3">{r.eventDate}</td>
                <td className="py-2 pe-3">{r.status}</td><td className="py-2 pe-3">{pkr(r.totalPkr)}</td>
                <td className="py-2 pe-3">{pkr(r.tokenPkr)}</td><td className="py-2 pe-3">{pkr(r.commissionPkr)}</td>
                <td className="py-2">{pkr(r.payoutDuePkr)}</td></tr>))}
            </tbody>
          </table>)}
        <p className="mt-3 text-xs text-muted">Payout due = token collected minus commission, released after the event completes.
          Balance is paid by the family before the event per contract.</p>
      </section>
    </div>
  );
}
