"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/Toast";
import { validateDisputeInput, DISPUTE_CATEGORIES } from "@/lib/chat-logic.mjs";

const CATEGORY_LABELS: Record<string, string> = {
  service_not_provided: "Service not provided",
  quality: "Quality problem",
  payment: "Payment / token problem",
  cancellation: "Cancellation problem",
  other: "Other",
};

/** Open a structured dispute on a booking, with optional evidence file. */
export default function DisputeModal({
  open, bookingId, bookingCode, vendorName, onClose, onSubmitted,
}: {
  open: boolean; bookingId: string; bookingCode?: string; vendorName?: string;
  onClose: () => void; onSubmitted?: (disputeId: string) => void;
}) {
  const { toast } = useToast();
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("service_not_provided");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setError(""); firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;

  async function submit() {
    const v = validateDisputeInput({ subject, category, description });
    if (!v.ok) { setError(v.error ?? "Check dispute details"); return; }
    if (file && file.size > 5 * 1024 * 1024) {
      setError("Evidence file must be 5 MB or smaller"); return;
    }
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/disputes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, subject: v.subject,
          category: v.category, description: v.description }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.disputeId) {
        setError(d.error ?? "Could not open dispute"); return;
      }
      if (file) {
        const form = new FormData(); form.append("file", file);
        const up = await fetch(`/api/disputes/${d.disputeId}/evidence`,
          { method: "POST", body: form });
        if (!up.ok) toast("Dispute opened, but evidence upload failed — add it from the dispute page");
      }
      toast("Dispute opened — our team will review it");
      onSubmitted?.(d.disputeId);
      onClose();
    } catch { setError("Could not open dispute — check your connection"); }
    finally { setLoading(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="presentation" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Open a dispute"
        className="card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-extrabold">Open a dispute</h2>
        <p className="text-sm text-muted">
          {vendorName ? `${vendorName} · ` : ""}
          {bookingCode ? `Booking ${bookingCode}. ` : ""}
          Tell us what went wrong; the vendor and our team will see this.
        </p>
        {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
        <label className="block text-sm font-semibold">Subject
          <input ref={firstRef} value={subject} maxLength={160}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Vendor did not arrive on event day" />
        </label>
        <label className="block text-sm font-semibold">Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {DISPUTE_CATEGORIES.map((c: string) =>
              <option key={c} value={c}>{CATEGORY_LABELS[c] ?? c}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">What happened?
          <textarea value={description} maxLength={4000} rows={5}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Dates, promises made, what actually happened (min 10 characters)" />
        </label>
        <label className="block text-sm font-semibold">
          Evidence (optional, image/PDF up to 5 MB)
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn-ghost" onClick={onClose}
            disabled={loading}>Cancel</button>
          <button type="button" className="btn" onClick={submit} disabled={loading}>
            {loading ? "Opening…" : "Open dispute"}
          </button>
        </div>
        <p className="text-xs text-muted">
          Already opened one? <Link className="font-bold text-brand-700" href="/disputes">View my disputes</Link>
        </p>
      </div>
    </div>
  );
}
