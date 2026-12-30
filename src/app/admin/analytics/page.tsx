"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import type { Analytics } from "@/lib/db-types";

function Bars({ title, data }: { title: string; data: Record<string, number> }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, v]) => v));
  return (
    <section className="card" aria-label={title}>
      <h2 className="mb-3 text-lg font-extrabold">{title}</h2>
      {!entries.length && <p className="text-sm text-muted">No data yet.</p>}
      <div className="space-y-2">
        {entries.map(([k, v]) => (
          <div key={k}>
            <div className="flex justify-between text-sm"><span>{k}</span><strong>{v}</strong></div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-800"
              role="img" aria-label={`${k}: ${v}`}>
              <div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-gold-500"
                style={{ width: `${(v / max) * 100}%` }} />
            </div>
          </div>))}
      </div>
    </section>
  );
}

/** Admin analytics: live DB aggregates only — no demo fallback. */
export default function AdminAnalytics() {
  const [a, setA] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/admin/analytics")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.analytics) throw new Error(d.error ?? "Admin access required.");
        setA(d.analytics);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load analytics"));
  }, []);

  if (error) return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Admin analytics</h1>
      <p role="alert" className="card text-sm font-semibold">{error}</p>
      <p className="text-sm text-muted">
        Live numbers appear here once you are signed in as admin and the database is connected.
      </p>
    </div>
  );
  if (!a) return <div className="skeleton h-64" aria-busy="true" aria-label="Loading analytics" />;
  const cards: [string, string][] = [
    ["Total bookings", String(a.totalBookings)], ["Paid bookings", String(a.paidBookings)],
    ["Token collected", pkr(a.tokenCollectedPkr)], ["Commission earned", pkr(a.commissionPkr)],
    ["Gross booking value", pkr(a.grossPkr)], ["Open disputes", String(a.disputesOpen)],
  ];
  const isEmpty = a.totalBookings === 0
    && !Object.keys(a.vendorsByCity).length && !Object.keys(a.nicByStatus).length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">Admin analytics</h1>
        <Link className="btn-ghost" href="/admin">← Admin</Link>
      </div>
      {isEmpty && (
        <p className="card text-sm font-semibold">
          No bookings, vendors or NIC verifications yet. Real numbers will appear here as activity starts.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, v]) => (
          <div key={label} className="card"><p className="text-sm text-muted">{label}</p>
            <strong className="text-2xl">{v}</strong></div>))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Bars title="Vendors by city" data={a.vendorsByCity} />
        <Bars title="Vendors by category" data={a.vendorsByCategory} />
        <Bars title="Bookings by status" data={a.bookingsByStatus} />
        <Bars title="NIC queue by status" data={a.nicByStatus} />
      </div>
      <section className="card" aria-label="Exports">
        <h2 className="text-lg font-extrabold">Backup / export (CSV)</h2>
        <p className="mt-1 text-sm text-muted">Admin-only live exports. NIC and contact columns are never exported.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {["bookings", "vendors", "payments"].map((t) => (
            <a key={t} className="btn-ghost" href={`/api/admin/export?type=${t}`}>Export {t}</a>))}
        </div>
      </section>
    </div>
  );
}
