"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import type { Analytics } from "@/lib/db-types";

const SECTIONS = [
  { href: "/admin/users", title: "Users", text: "Profiles, roles and NIC status" },
  { href: "/admin/vendors", title: "Vendor approvals", text: "Approve / suspend vendor listings" },
  { href: "/admin/payments", title: "Token payments", text: "Verify Easypaisa / JazzCash / bank tokens, issue contracts" },
  { href: "/admin/nic-review", title: "NIC review queue", text: "Low-confidence / manual checks" },
  { href: "/admin/disputes", title: "Disputes", text: "Open booking disputes needing resolution" },
  { href: "/admin/analytics", title: "Analytics & exports", text: "Bookings, token, commission, vendors, NIC queue, CSV backup" },
  { href: "/admin/settings", title: "Commission, plans & deals", text: "Commission defaults, featured plans, platform-deal coupons" },
];

/** Admin home: live headline stats (real DB only) + section links. */
export default function Admin() {
  const [a, setA] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/admin/analytics")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.analytics) throw new Error(d.error ?? "Could not load stats");
        setA(d.analytics);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load stats"));
  }, []);

  const cards: [string, string][] = a ? [
    ["Total bookings", String(a.totalBookings)],
    ["Paid bookings", String(a.paidBookings)],
    ["Token collected", pkr(a.tokenCollectedPkr)],
    ["Commission earned", pkr(a.commissionPkr)],
    ["Gross booking value", pkr(a.grossPkr)],
    ["Open disputes", String(a.disputesOpen)],
  ] : [];

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Admin</h1>
      {error && <p role="alert" className="card text-sm font-semibold">{error}</p>}
      {!a && !error &&
        <div className="skeleton h-32" aria-busy="true" aria-label="Loading admin stats" />}
      {a && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(([label, v]) => (
            <div key={label} className="card">
              <p className="text-sm text-muted">{label}</p>
              <strong className="text-2xl">{v}</strong>
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((s) => (
          <Link key={s.href} href={s.href} className="card">
            <strong>{s.title}</strong>
            <p className="text-sm text-muted">{s.text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
