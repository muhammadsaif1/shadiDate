"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { pkr } from "@/lib/format";

interface DisputeRow {
  id: string; bookingCode: string; vendorName: string; subject: string;
  status: string; bookingStatus: string; eventDate: string; totalPkr: number;
  resolution: string | null; openedAt: string | null; resolvedAt: string | null;
}

/** Admin dispute queue. Detail + resolution live at /disputes/[id]. */
export default function AdminDisputes() {
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [total, setTotal] = useState(0);
  const [msg, setMsg] = useState("Loading disputes…");
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("open");
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), status: statusFilter });
    if (submittedQuery) params.set("q", submittedQuery);
    const res = await fetch(`/api/admin/disputes?${params}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(d.error ?? "Admin access required."); setDisputes([]); return; }
    setDisputes(d.disputes ?? []);
    setTotal(d.total ?? 0);
    setMsg(d.disputes?.length ? ""
      : statusFilter === "open"
        ? "No open disputes. Booking disputes will appear here."
        : "No disputes match your filters.");
  }, [page, statusFilter, submittedQuery]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold">Disputes</h1>
      <form className="grid gap-3 sm:grid-cols-[1fr_200px_auto]"
        onSubmit={(e) => { e.preventDefault(); setPage(1); setSubmittedQuery(query.trim()); }}>
        <label className="text-sm font-semibold">Search disputes
          <input type="search" placeholder="Booking code or subject"
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="text-sm font-semibold">Status
          <select value={statusFilter}
            onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
            <option value="all">All</option>
          </select>
        </label>
        <button className="btn self-end">Search</button>
      </form>
      {msg && <p role="status" className="card text-sm font-semibold">{msg}</p>}
      <div className="space-y-3">
        {disputes.map((d) => (
          <div key={d.id} className="card flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <strong>{d.bookingCode}</strong>
              <span className="chip ml-2">{d.status}</span>
              <p className="truncate text-sm">{d.subject || "No subject given"}</p>
              <p className="text-sm text-muted">
                {d.vendorName} · event {d.eventDate} · {pkr(d.totalPkr)}
                {" "}· booking {d.bookingStatus}
                {d.openedAt ? ` · opened ${new Date(d.openedAt).toLocaleDateString()}` : ""}
              </p>
              {d.resolution && (
                <p className="text-sm text-muted">Resolution: {d.resolution}</p>
              )}
            </div>
            <Link href={`/disputes/${d.id}`} className="btn px-3 py-1.5">
              {d.status === "open" ? "Open / resolve" : "View"}
            </Link>
          </div>
        ))}
      </div>
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted">{total} dispute(s) · page {page} of {totalPages}</span>
          <span className="flex gap-2">
            <button className="btn-ghost px-3 py-1.5" disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
            <button className="btn-ghost px-3 py-1.5" disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</button>
          </span>
        </div>
      )}
    </div>
  );
}
