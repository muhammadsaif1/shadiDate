"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

interface DisputeItem {
  id: string; bookingCode: string | null; vendorName: string; subject: string;
  category: string; status: string; createdAt: string; openedByMe: boolean;
}
const STATUS_LABELS: Record<string, string> = {
  open: "Open", under_review: "Under review",
  resolved: "Resolved", rejected: "Rejected",
};

export default function DisputesPage() {
  const [items, setItems] = useState<DisputeItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/disputes").then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "Could not load disputes"); return; }
      setItems(d.disputes ?? []);
    }).catch(() => setError("Could not load disputes — check your connection"));
  }, []);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-3xl font-extrabold">My disputes</h1>
      <p className="text-sm text-muted">
        Problems with a booking? Open a dispute from your{" "}
        <Link className="font-bold text-brand-700" href="/dashboard">dashboard</Link>{" "}
        and our team will review it with the vendor.
      </p>
      {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      {items === null && !error && (
        <div className="space-y-2" aria-label="Loading disputes">
          {[1, 2].map((i) => <div key={i} className="skeleton h-20" />)}
        </div>)}
      {items !== null && items.length === 0 && (
        <p className="card text-sm text-muted">
          No disputes — Alhamdulillah, all smooth. If something goes wrong
          with a booking, you can open one from the dashboard.</p>)}
      <ul className="space-y-2">
        {(items ?? []).map((d) => (
          <li key={d.id}>
            <Link href={`/disputes/${d.id}`}
              className="card flex flex-wrap items-center justify-between gap-2 !p-4">
              <span className="min-w-0">
                <strong className="block truncate">{d.subject}</strong>
                <span className="text-sm text-muted">
                  {d.vendorName}{d.bookingCode ? ` · ${d.bookingCode}` : ""} ·{" "}
                  {new Date(d.createdAt).toLocaleDateString([], {
                    day: "numeric", month: "short", year: "numeric" })}
                  {d.openedByMe ? " · opened by you" : ""}
                </span>
              </span>
              <span className="chip">{STATUS_LABELS[d.status] ?? d.status}</span>
            </Link>
          </li>))}
      </ul>
    </div>
  );
}
