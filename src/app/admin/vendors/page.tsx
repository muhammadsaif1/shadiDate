"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/Toast";
import { paginate } from "@/lib/auth-logic.mjs";

interface VendorRow {
  id: string; business_name: string; slug: string; area: string | null;
  starting_price_pkr: number; status: string; is_demo: boolean; created_at: string;
  cities: { name: string } | null; categories: { name: string } | null;
}
type Decision = "approve" | "suspend" | "pending_review";
interface ConfirmState { title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }

export default function AdminVendors() {
  const { toast } = useToast();
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [msg, setMsg] = useState("Loading vendors…");
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/vendors");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error ?? "Admin access required."); return; }
    setVendors(data.vendors ?? []);
    setMsg(data.vendors?.length ? "" : "No vendors yet. Vendors appear here after onboarding.");
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [query, statusFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vendors.filter((v) =>
      (statusFilter === "all" || v.status === statusFilter)
      && (!q || [v.business_name, v.slug, v.area ?? "", v.cities?.name ?? "",
        v.categories?.name ?? "", v.status].join(" ").toLowerCase().includes(q)));
  }, [vendors, query, statusFilter]);
  const { rows, totalPages, total } = paginate(filtered, page, 20);

  async function decide(id: string, decision: Decision) {
    setBusy(id);
    try {
      const res = await fetch("/api/admin/vendors", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Decision failed");
      toast(`Vendor ${data.status}`);
      setMsg("");
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Decision failed"); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold">Vendor approvals</h1>
      <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
        <label className="text-sm font-semibold">Search vendors
          <input type="search" placeholder="Name, city, category or area"
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="text-sm font-semibold">Status
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="pending_review">Pending review</option>
            <option value="approved">Approved</option>
            <option value="draft">Draft</option>
            <option value="suspended">Suspended</option>
          </select>
        </label>
      </div>
      {msg && <p role="status" className="card text-sm font-semibold">{msg}</p>}
      {!msg && total === 0 && (
        <p className="card text-sm font-semibold">No vendors match your search.</p>
      )}
      {rows.map((v) => (
        <div key={v.id} className="card flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong>{v.business_name}</strong>
            {v.is_demo && <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-100">DEMO LISTING</span>}
            <p className="text-sm text-muted">
              {v.categories?.name ?? "—"} · {v.cities?.name ?? "—"}{v.area ? ` · ${v.area}` : ""}
              {" "}· from Rs {v.starting_price_pkr.toLocaleString()} · <strong>{v.status}</strong>
            </p>
          </div>
          <div className="flex gap-2">
            {v.status !== "approved" && (
              <button className="btn" disabled={busy === v.id}
                onClick={() => decide(v.id, "approve")}>Approve</button>
            )}
            {v.status === "approved" && (
              <button className="btn-ghost" disabled={busy === v.id}
                onClick={() => setConfirm({
                  title: `Suspend ${v.business_name}?`,
                  body: "The listing will immediately stop appearing in public search. Existing bookings are not cancelled.",
                  confirmLabel: "Suspend vendor", danger: true,
                  onConfirm: () => decide(v.id, "suspend"),
                })}>Suspend</button>
            )}
            {v.status === "suspended" && (
              <button className="btn-ghost" disabled={busy === v.id}
                onClick={() => decide(v.id, "pending_review")}>Back to review</button>
            )}
          </div>
        </div>
      ))}
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted">{total} vendor(s) · page {Math.min(page, totalPages)} of {totalPages}</span>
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
              <button className={confirm.danger
                ? "btn bg-red-700 hover:bg-red-800" : "btn"}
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
