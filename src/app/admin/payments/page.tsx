"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { pkr } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { paginate } from "@/lib/auth-logic.mjs";
import type { AdminPaymentRow } from "@/lib/db-types";

interface ConfirmState { title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }

/** Admin token verification queue: search, filter, paginate, confirm. */
export default function AdminPayments() {
  const { toast } = useToast();
  const [payments, setPayments] = useState<AdminPaymentRow[]>([]);
  const [msg, setMsg] = useState("Loading pending token payments…");
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [providerFilter, setProviderFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/payments");
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(d.error ?? "Admin login required"); return; }
    setPayments(d.payments ?? []);
    setMsg(d.payments?.length ? "" : "No pending token payments.");
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [query, providerFilter]);

  const providers = useMemo(
    () => [...new Set(payments.map((p) => p.provider))].sort(), [payments]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) =>
      (providerFilter === "all" || p.provider === providerFilter)
      && (!q || [p.bookings?.booking_code ?? "", p.bookings?.vendors?.business_name ?? "",
        p.provider, p.provider_ref ?? ""].join(" ").toLowerCase().includes(q)));
  }, [payments, query, providerFilter]);
  const { rows, totalPages, total } = paginate(filtered, page, 20);

  async function decide(paymentId: string, decision: "verify" | "reject") {
    setBusy(paymentId);
    try {
      const res = await fetch("/api/admin/payments", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId, decision }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Failed");
      toast(decision === "verify"
        ? `Token verified — contract ${d.contractCode} issued, date locked.`
        : "Payment rejected.");
      setMsg("");
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Failed"); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Token payment verification</h1>
      <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
        <label className="text-sm font-semibold">Search payments
          <input type="search" placeholder="Booking code, vendor or reference"
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="text-sm font-semibold">Provider
          <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}>
            <option value="all">All providers</option>
            {providers.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      </div>
      {msg && <p role="status" className="card text-sm font-semibold">{msg}</p>}
      {!msg && total === 0 && (
        <p className="card text-sm font-semibold">No pending payments match your search.</p>
      )}
      <div className="space-y-3">
        {rows.map((p) => (
          <div key={p.id} className="card flex flex-wrap items-center justify-between gap-3 text-sm">
            <span><strong>{p.bookings?.booking_code}</strong> · {p.bookings?.vendors?.business_name} · {p.bookings?.event_date}<br />
              <span className="text-muted">{p.provider} · ref {p.provider_ref ?? "—"} · {new Date(p.created_at).toLocaleString()}</span></span>
            <span className="font-extrabold">{pkr(p.amount_pkr)}</span>
            <span className="flex gap-2">
              <button className="btn px-3 py-1.5" disabled={busy === p.id}
                onClick={() => setConfirm({
                  title: `Verify token for ${p.bookings?.booking_code ?? "booking"}?`,
                  body: `${pkr(p.amount_pkr)} via ${p.provider} (ref ${p.provider_ref ?? "—"}). Verifying locks the date and issues the contract.`,
                  confirmLabel: "Verify token",
                  onConfirm: () => decide(p.id, "verify"),
                })}>Verify token</button>
              <button className="btn-ghost px-3 py-1.5" disabled={busy === p.id}
                onClick={() => setConfirm({
                  title: `Reject payment for ${p.bookings?.booking_code ?? "booking"}?`,
                  body: "The customer will need to pay again with a valid reference. The date is not locked.",
                  confirmLabel: "Reject payment", danger: true,
                  onConfirm: () => decide(p.id, "reject"),
                })}>Reject</button>
            </span>
          </div>))}
      </div>
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted">{total} payment(s) · page {Math.min(page, totalPages)} of {totalPages}</span>
          <span className="flex gap-2">
            <button className="btn-ghost px-3 py-1.5" disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
            <button className="btn-ghost px-3 py-1.5" disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</button>
          </span>
        </div>
      )}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog" aria-modal="true" aria-label={confirm.title}>
          <div className="card w-full max-w-md space-y-4">
            <h2 className="text-xl font-extrabold">{confirm.title}</h2>
            <p className="text-sm text-muted">{confirm.body}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-ghost" onClick={() => setConfirm(null)}>Cancel</button>
              <button className={confirm.danger ? "btn bg-red-700 hover:bg-red-800" : "btn"}
                onClick={() => { const fn = confirm.onConfirm; setConfirm(null); fn(); }}>
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
