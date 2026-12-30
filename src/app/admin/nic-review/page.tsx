"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/Toast";

interface ConfirmState { title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }

interface QueueItem {
  id: string; user_id: string; full_name: string | null; cnic_masked: string | null;
  date_of_birth: string | null; expiry_date: string | null;
  ocr_confidence: number | null; ocr_provider: string | null;
  hasImages: boolean; duplicateCnicWarning: boolean; created_at: string;
}

export default function NicReview() {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [retentionDue, setRetentionDue] = useState(0);
  const [msg, setMsg] = useState("Loading queue…");
  const [images, setImages] = useState<Record<string, { frontUrl: string; backUrl: string }>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/nic-review");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error ?? "Admin access required. Login as admin (see README)."); return; }
    setQueue(data.queue ?? []);
    setRetentionDue(data.retentionDue ?? 0);
    setMsg(data.queue?.length ? "" : "Queue is clear. No pending NIC verifications.");
  }, []);
  useEffect(() => { load(); }, [load]);

  async function post(body: unknown) {
    const res = await fetch("/api/admin/nic-review", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Request failed");
    return data;
  }

  async function viewImages(id: string) {
    setBusy(id);
    try {
      const data = await post({ action: "image-urls", id });
      setImages((prev) => ({ ...prev, [id]: data }));
    } catch (e) { setMsg(e instanceof Error ? e.message : "Could not open images"); }
    finally { setBusy(null); }
  }

  async function decide(id: string, decision: "approve" | "reject") {
    if (decision === "reject" && !(reasons[id] ?? "").trim()) {
      setMsg("Write a rejection reason first — the user sees it and re-uploads.");
      return;
    }
    setBusy(id);
    try {
      await post({ action: "decision", id, decision, reason: reasons[id] });
      toast(decision === "approve" ? "NIC approved. Image deletion scheduled in 30 days." : "NIC rejected with reason.");
      setMsg("");
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Decision failed"); }
    finally { setBusy(null); }
  }

  async function runRetention() {
    setBusy("retention");
    try {
      const data = await post({ action: "retention" });
      toast(`Retention done: ${data.deleted} verification image set(s) deleted.`);
      setMsg("");
      await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Retention failed"); }
    finally { setBusy(null); }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return queue;
    return queue.filter((item) =>
      [item.full_name ?? "", item.cnic_masked ?? ""].join(" ").toLowerCase().includes(q));
  }, [queue, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">NIC review queue</h1>
        <button className="btn-ghost" disabled={busy === "retention"} onClick={runRetention}>
          Delete retention-due images ({retentionDue})
        </button>
      </div>
      <p className="text-sm text-muted">
        Lowest OCR confidence first. Images open via 5-minute signed URLs and every view is audit-logged.
        Full CNIC is never shown — compare the masked number against the image.
      </p>
      <label className="block text-sm font-semibold">Search queue
        <input type="search" placeholder="Name or masked CNIC"
          value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {msg && <p role="status" className="card text-sm font-semibold">{msg}</p>}
      {!msg && queue.length > 0 && filtered.length === 0 && (
        <p className="card text-sm font-semibold">No pending verifications match your search.</p>
      )}
      {filtered.map((item) => (
        <div key={item.id} className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{item.full_name ?? "Unnamed"}</strong>
            <span className="text-sm text-muted">
              {item.cnic_masked ?? "CNIC not read"} · DOB {item.date_of_birth ?? "—"} · Expiry {item.expiry_date ?? "—"}
            </span>
          </div>
          <p className="text-sm text-muted">
            OCR confidence {item.ocr_confidence != null ? `${Math.round(Number(item.ocr_confidence) * 100)}%` : "—"}
            {" "}({item.ocr_provider ?? "manual"}) · submitted {new Date(item.created_at).toLocaleString()}
          </p>
          {item.duplicateCnicWarning && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-200">
              ⚠ Duplicate warning: this CNIC hash exists on another account. Check carefully before approving.
            </p>
          )}
          {images[item.id] ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {/* Signed private URLs, short-lived. Plain img: next/image would proxy/cache them. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={images[item.id].frontUrl} alt="CNIC front" className="w-full rounded-lg ring-1 ring-black/10" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={images[item.id].backUrl} alt="CNIC back" className="w-full rounded-lg ring-1 ring-black/10" />
            </div>
          ) : (
            <button className="btn-ghost" disabled={!item.hasImages || busy === item.id} onClick={() => viewImages(item.id)}>
              {item.hasImages ? "View NIC images (audit-logged)" : "No images uploaded"}
            </button>
          )}
          <input
            placeholder="Rejection reason (required to reject)"
            value={reasons[item.id] ?? ""}
            onChange={(e) => setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))}
          />
          <div className="flex gap-3">
            <button className="btn" disabled={busy === item.id}
              onClick={() => setConfirm({
                title: `Approve NIC for ${item.full_name ?? "this user"}?`,
                body: "They will be able to book and list as a vendor. Verification images are scheduled for deletion in 30 days.",
                confirmLabel: "Approve NIC",
                onConfirm: () => decide(item.id, "approve"),
              })}>Approve</button>
            <button className="btn-ghost" disabled={busy === item.id}
              onClick={() => {
                if (!(reasons[item.id] ?? "").trim()) {
                  setMsg("Write a rejection reason first — the user sees it and re-uploads.");
                  return;
                }
                setConfirm({
                  title: `Reject NIC for ${item.full_name ?? "this user"}?`,
                  body: `Reason shown to the user: ${reasons[item.id]}`,
                  confirmLabel: "Reject NIC", danger: true,
                  onConfirm: () => decide(item.id, "reject"),
                });
              }}>Reject</button>
          </div>
        </div>
      ))}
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
