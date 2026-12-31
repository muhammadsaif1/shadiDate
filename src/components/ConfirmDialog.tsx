"use client";
import { useEffect, useRef } from "react";
import { useLang } from "./LanguageProvider";

/** Accessible confirmation dialog replacing window.confirm. */
export default function ConfirmDialog({
  open, title, message, confirmLabel, cancelLabel,
  danger = false, loading = false, onConfirm, onClose,
}: {
  open: boolean; title: string; message: string;
  confirmLabel?: string; cancelLabel?: string;
  danger?: boolean; loading?: boolean;
  onConfirm: () => void; onClose: () => void;
}) {
  const { t } = useLang();
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="presentation" onClick={onClose}>
      <div role="alertdialog" aria-modal="true" aria-label={title}
        className="card w-full max-w-md space-y-4"
        onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-extrabold">{title}</h2>
        <p className="text-sm text-muted">{message}</p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn-ghost" onClick={onClose}
            disabled={loading}>{cancelLabel ?? t("cancel")}</button>
          <button type="button" ref={confirmRef} onClick={onConfirm}
            disabled={loading}
            className={danger
              ? "btn bg-red-600 hover:bg-red-700"
              : "btn"}>
            {loading ? t("pleaseWait") : confirmLabel ?? t("confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
