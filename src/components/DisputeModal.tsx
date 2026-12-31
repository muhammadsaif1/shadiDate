"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { validateDisputeInput, DISPUTE_CATEGORIES } from "@/lib/chat-logic.mjs";
import { dispT, dispCategory, dispError, type DispKey } from "@/lib/i18n-disputes";

/** Open a structured dispute on a booking, with optional evidence file. */
export default function DisputeModal({
  open, bookingId, bookingCode, vendorName, onClose, onSubmitted,
}: {
  open: boolean; bookingId: string; bookingCode?: string; vendorName?: string;
  onClose: () => void; onSubmitted?: (disputeId: string) => void;
}) {
  const { toast } = useToast();
  const { lang } = useLang();
  const t = (k: DispKey) => dispT(lang, k);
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
    if (!v.ok) { setError(t("invalidDetails")); return; }
    if (file && file.size > 5 * 1024 * 1024) {
      setError(t("evidenceTooBig")); return;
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
        setError(dispError(lang, d, "createFailed")); return;
      }
      if (file) {
        const form = new FormData(); form.append("file", file);
        const up = await fetch(`/api/disputes/${d.disputeId}/evidence`,
          { method: "POST", body: form });
        if (!up.ok) toast(t("evidenceAfterFailed"));
      }
      toast(t("openedToast"));
      onSubmitted?.(d.disputeId);
      onClose();
    } catch { setError(t("createFailed")); }
    finally { setLoading(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="presentation" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={t("openDispute")}
        className="card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-extrabold">{t("openDispute")}</h2>
        <p className="text-sm text-muted">
          {vendorName ? `${vendorName} · ` : ""}
          {bookingCode ? `${t("booking")} ${bookingCode}. ` : ""}
          {t("modalIntro")}
        </p>
        {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
        <label className="block text-sm font-semibold">{t("subject")}
          <input ref={firstRef} value={subject} maxLength={160}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={t("subjectPlaceholder")} />
        </label>
        <label className="block text-sm font-semibold">{t("category")}
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {DISPUTE_CATEGORIES.map((c: string) =>
              <option key={c} value={c}>{dispCategory(lang, c)}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">{t("whatHappened")}
          <textarea value={description} maxLength={4000} rows={5}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("descriptionPlaceholder")} />
        </label>
        <label className="block text-sm font-semibold">
          {t("evidenceOptional")}
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn-ghost" onClick={onClose}
            disabled={loading}>{t("cancel")}</button>
          <button type="button" className="btn" onClick={submit} disabled={loading}>
            {loading ? t("opening") : t("openDispute")}
          </button>
        </div>
        <p className="text-xs text-muted">
          {t("alreadyOpenedOne")}{" "}
          <Link className="font-bold text-brand-700" href="/disputes">{t("viewMyDisputes")}</Link>
        </p>
      </div>
    </div>
  );
}
