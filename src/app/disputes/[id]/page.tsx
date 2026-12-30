"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/Toast";

interface Dispute {
  id: string; bookingCode: string | null; eventDate: string | null;
  vendorName: string; subject: string; category: string; description: string;
  status: string; adminResponse: string | null; resolution: string | null;
  createdAt: string; resolvedAt: string | null;
}
interface Msg { id: string; body: string; isAdmin: boolean; mine: boolean;
  senderName: string; createdAt: string }
const STATUS_LABELS: Record<string, string> = {
  open: "Open", under_review: "Under review",
  resolved: "Resolved", rejected: "Rejected",
};
const fmt = (iso: string) => new Date(iso).toLocaleString([], {
  day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function DisputeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [dispute, setDispute] = useState<Dispute | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [evidence, setEvidence] = useState<{ name: string; url: string | null }[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminStatus, setAdminStatus] = useState("under_review");
  const [adminResponse, setAdminResponse] = useState("");
  const [resolution, setResolution] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/disputes/${id}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "Could not load this dispute"); return; }
      setError(""); setDispute(d.dispute); setMessages(d.messages ?? []);
      setEvidence(d.evidence ?? []); setIsAdmin(Boolean(d.isAdmin));
      setAdminStatus(d.dispute?.status === "open" ? "under_review"
        : d.dispute?.status ?? "under_review");
    } catch { setError("Could not load this dispute — check your connection"); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function reply() {
    if (!draft.trim() || busy) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/disputes/${id}/messages`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: draft.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error ?? "Reply not sent"); return; }
      setDraft(""); setMessages((m) => [...m, d.message]); load();
    } catch { toast("Reply not sent — check your connection"); }
    finally { setBusy(false); }
  }
  async function uploadEvidence(f: File | null) {
    if (!f || busy) return;
    if (f.size > 5 * 1024 * 1024) { toast("Evidence must be 5 MB or smaller"); return; }
    setBusy(true);
    try {
      const form = new FormData(); form.append("file", f);
      const r = await fetch(`/api/disputes/${id}/evidence`,
        { method: "POST", body: form });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error ?? "Evidence upload failed"); return; }
      toast("Evidence attached"); load();
    } catch { toast("Evidence upload failed"); }
    finally { setBusy(false); }
  }
  async function adminSave() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/disputes/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: adminStatus,
          adminResponse: adminResponse.trim() || undefined,
          resolution: resolution.trim() || undefined }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error ?? "Update failed"); return; }
      toast("Dispute updated"); setAdminResponse(""); load();
    } catch { toast("Update failed"); }
    finally { setBusy(false); }
  }

  const open = dispute && ["open", "under_review"].includes(dispute.status);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/disputes" className="text-sm font-bold text-brand-700">
        ← My disputes</Link>
      {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      {!dispute && !error && <div className="skeleton h-48" aria-label="Loading dispute" />}
      {dispute && (
        <>
          <section className="card space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h1 className="text-2xl font-extrabold">{dispute.subject}</h1>
              <span className="chip">
                {STATUS_LABELS[dispute.status] ?? dispute.status}</span>
            </div>
            <p className="text-sm text-muted">
              {dispute.vendorName}
              {dispute.bookingCode ? ` · Booking ${dispute.bookingCode}` : ""}
              {dispute.eventDate ? ` · Event ${dispute.eventDate}` : ""}
              {` · Opened ${fmt(dispute.createdAt)}`}
            </p>
            <p className="whitespace-pre-wrap text-sm">{dispute.description}</p>
            {dispute.resolution && (
              <p className="alert-success rounded-lg border border-line bg-raised px-3 py-2 text-sm">
                <strong>Resolution:</strong> {dispute.resolution}</p>)}
            <div>
              <h2 className="text-sm font-extrabold">Evidence</h2>
              {evidence.length === 0
                ? <p className="text-sm text-muted">No evidence attached yet.</p>
                : <ul className="mt-1 space-y-1 text-sm">
                    {evidence.map((e, i) => (
                      <li key={i}>{e.url
                        ? <a className="font-bold text-brand-700 underline"
                            href={e.url} target="_blank" rel="noreferrer">
                            📎 {e.name}</a>
                        : `📎 ${e.name} (link unavailable)`}</li>))}
                  </ul>}
              {open && (
                <label className="btn-ghost mt-2 cursor-pointer">
                  Attach evidence (image/PDF ≤5 MB)
                  <input type="file" className="hidden"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => uploadEvidence(e.target.files?.[0] ?? null)} />
                </label>)}
            </div>
          </section>

          <section className="card space-y-3" aria-label="Dispute timeline">
            <h2 className="text-lg font-extrabold">Timeline</h2>
            {messages.length === 0 && (
              <p className="text-sm text-muted">
                No replies yet. Our team reviews disputes in order.</p>)}
            {messages.map((m) => (
              <div key={m.id} className={`rounded-xl border border-line p-3 text-sm ${
                m.isAdmin ? "bg-brand-100 dark:bg-brand-800" : ""}`}>
                <p className="font-bold">{m.senderName}
                  {m.isAdmin && <span className="chip ms-2">Support</span>}
                  <span className="ms-2 text-xs font-normal text-muted">
                    {fmt(m.createdAt)}</span></p>
                <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
              </div>))}
            {open ? (
              <div className="flex items-end gap-2">
                <textarea value={draft} rows={2} maxLength={2000}
                  aria-label="Reply" placeholder="Add details or reply…"
                  onChange={(e) => setDraft(e.target.value)} />
                <button type="button" className="btn shrink-0" onClick={reply}
                  disabled={busy || !draft.trim()}>
                  {busy ? "Sending…" : "Reply"}</button>
              </div>
            ) : <p className="text-sm text-muted">
                This dispute is closed. Open a new one from your dashboard if
                a new problem occurs.</p>}
          </section>

          {isAdmin && (
            <section className="card space-y-3" aria-label="Admin decision">
              <h2 className="text-lg font-extrabold">Admin decision</h2>
              <label className="block text-sm font-semibold">Status
                <select value={adminStatus}
                  onChange={(e) => setAdminStatus(e.target.value)}>
                  {Object.entries(STATUS_LABELS).map(([v, label]) =>
                    <option key={v} value={v}>{label}</option>)}
                </select></label>
              <label className="block text-sm font-semibold">
                Response to parties (posted to timeline)
                <textarea value={adminResponse} rows={3} maxLength={4000}
                  onChange={(e) => setAdminResponse(e.target.value)} /></label>
              <label className="block text-sm font-semibold">
                Resolution (required to resolve/reject)
                <textarea value={resolution} rows={2} maxLength={4000}
                  onChange={(e) => setResolution(e.target.value)} /></label>
              <button type="button" className="btn" onClick={adminSave}
                disabled={busy}>{busy ? "Saving…" : "Save decision"}</button>
            </section>)}
        </>)}
    </div>
  );
}
