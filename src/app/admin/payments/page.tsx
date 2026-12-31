"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { payT, type PayKey } from "@/lib/i18n-payments";
import type { AdminPaymentRow } from "@/lib/db-types";

interface Submission {
  id: string; booking_id: string | null; premium_request_id: string | null;
  payer_id: string; method: string; txn_reference: string;
  amount_pkr: number; status: string; has_screenshot: boolean;
  rejection_reason: string | null; internal_notes: string | null;
  reviewed_at: string | null; created_at: string;
  bookings: { booking_code: string; event_date: string; status: string;
    vendors: { business_name: string } | null } | null;
  premium_requests: { plan_code: string; status: string;
    vendors: { business_name: string } | null } | null;
}

/**
 * Admin payment verification dashboard (Phase 6): search transaction ID,
 * filter by status/type, view private screenshot (signed, admin-only),
 * verify/reject with reason + internal notes, full history. Legacy
 * pre-Phase-6 token payments keep their queue below.
 */
export default function AdminPayments() {
  const { toast } = useToast();
  const { lang } = useLang();
  const t = (k: PayKey) => payT(lang, k);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [legacy, setLegacy] = useState<AdminPaymentRow[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("pending");
  const [type, setType] = useState("all");
  const [decision, setDecision] = useState<{
    sub: Submission; kind: "verify" | "reject";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [screenshotUrl, setScreenshotUrl] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ status, type });
    if (query.trim()) params.set("q", query.trim());
    const [res, legacyRes] = await Promise.all([
      fetch(`/api/payments/admin?${params}`),
      fetch("/api/admin/payments"),
    ]);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMsg(d.code === "migration_required" ? t("migrationRequired")
        : d.error ?? t("loginRequired"));
      setSubmissions([]);
    } else {
      setSubmissions(d.submissions ?? []);
      setMsg("");
    }
    const ld = await legacyRes.json().catch(() => ({}));
    setLegacy(legacyRes.ok ? ld.payments ?? [] : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, type, query, lang]);
  useEffect(() => {
    const timer = setTimeout(load, query ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, query]);

  async function decide() {
    if (!decision) return;
    if (decision.kind === "reject" && reason.trim().length < 3) {
      setMsg(t("rejectionReason"));
      return;
    }
    setBusy(decision.sub.id);
    try {
      const res = await fetch("/api/payments/admin", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: decision.sub.id,
          decision: decision.kind, reason: reason.trim(),
          internalNotes: notes.trim() }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(d.code === "self_verification"
          ? t("selfVerification") : d.error || t("somethingWrong"));
      toast(decision.kind === "verify" ? t("verifiedTitle") : t("statusRejected"));
      setDecision(null); setReason(""); setNotes(""); setScreenshotUrl("");
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t("somethingWrong"));
    } finally { setBusy(null); }
  }

  async function viewScreenshot(sub: Submission) {
    setBusy(sub.id); setScreenshotUrl("");
    try {
      const res = await fetch("/api/payments/admin/screenshot", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: sub.id }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || t("noScreenshot"));
      setScreenshotUrl(d.signedUrl);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t("somethingWrong"));
    } finally { setBusy(null); }
  }

  async function decideLegacy(paymentId: string, kind: "verify" | "reject") {
    setBusy(paymentId);
    try {
      const res = await fetch("/api/admin/payments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId, decision: kind }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || t("somethingWrong"));
      toast(kind === "verify" ? t("verifiedTitle") : t("statusRejected"));
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t("somethingWrong"));
    } finally { setBusy(null); }
  }

  const statusLabel = (s: string) => t(
    s === "pending" ? "statusPending" : s === "verified" ? "statusVerified"
    : s === "rejected" ? "statusRejected" : s === "cancelled" ? "statusCancelled"
    : "statusExpired");
  const subTitle = (s: Submission) => s.booking_id
    ? `${t("bookingToken")} · ${s.bookings?.booking_code ?? ""} · ${s.bookings?.vendors?.business_name ?? ""} · ${s.bookings?.event_date ?? ""}`
    : `${t("premiumPlan")} · ${s.premium_requests?.plan_code ?? ""} · ${s.premium_requests?.vendors?.business_name ?? ""}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">{t("adminPaymentsTitle")}</h1>
        <Link className="btn-ghost" href="/admin/payment-accounts">
          {t("platformAccountsTitle")}</Link>
      </div>
      <p className="text-sm text-muted">{t("adminPaymentsHelp")}</p>

      <div className="grid gap-3 sm:grid-cols-[1fr_180px_180px]">
        <label className="text-sm font-semibold">{t("searchTxn")}
          <input type="search" value={query}
            onChange={(e) => setQuery(e.target.value)} /></label>
        <label className="text-sm font-semibold">{t("filterStatus")}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="pending">{t("statusPending")}</option>
            <option value="verified">{t("statusVerified")}</option>
            <option value="rejected">{t("statusRejected")}</option>
            <option value="cancelled">{t("statusCancelled")}</option>
            <option value="expired">{t("statusExpired")}</option>
            <option value="all">{t("all")} ({t("history")})</option>
          </select></label>
        <label className="text-sm font-semibold">{t("filterType")}
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="all">{t("all")}</option>
            <option value="booking">{t("bookingToken")}</option>
            <option value="premium">{t("premiumPlan")}</option>
          </select></label>
      </div>

      {msg && <p role="alert" className="card text-sm font-semibold">{msg}</p>}
      {!msg && submissions.length === 0 && (
        <p className="card text-sm font-semibold">{t("noPayments")}</p>)}

      <div className="space-y-3">
        {submissions.map((s) => (
          <div key={s.id} className="card space-y-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <strong>{subTitle(s)}</strong>
                <span className="chip ml-2">{statusLabel(s.status)}</span>
                <br />
                <span className="text-muted">
                  {s.method} · {t("txnId")}: {s.txn_reference} ·{" "}
                  {new Date(s.created_at).toLocaleString()}
                  {s.reviewed_at
                    ? ` · ${new Date(s.reviewed_at).toLocaleString()}` : ""}
                </span>
                {s.rejection_reason && (
                  <><br /><span>{t("reason")}: {s.rejection_reason}</span></>)}
                {s.internal_notes && (
                  <><br /><span className="text-muted">
                    {t("internalNotes")}: {s.internal_notes}</span></>)}
              </span>
              <span className="font-extrabold">{pkr(s.amount_pkr)}</span>
            </div>
            <span className="flex flex-wrap gap-2">
              {s.has_screenshot ? (
                <button className="btn-ghost px-3 py-1.5" disabled={busy === s.id}
                  onClick={() => viewScreenshot(s)}>{t("viewScreenshot")}</button>
              ) : (
                <span className="text-muted">
                  {s.status === "pending" ? t("noScreenshot") : t("screenshotDeleted")}
                </span>)}
              {s.status === "pending" && (
                <>
                  <button className="btn px-3 py-1.5" disabled={busy === s.id}
                    onClick={() => { setDecision({ sub: s, kind: "verify" });
                      setReason(""); setNotes(""); }}>{t("verify")}</button>
                  <button className="btn-ghost px-3 py-1.5" disabled={busy === s.id}
                    onClick={() => { setDecision({ sub: s, kind: "reject" });
                      setReason(""); setNotes(""); }}>{t("reject")}</button>
                </>)}
            </span>
          </div>))}
      </div>

      {screenshotUrl && (
        <div className="card space-y-2">
          <p className="text-sm font-semibold">{t("viewScreenshot")} (5 min)</p>
          {/* Signed private URL, admin-only, short-lived by design. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={screenshotUrl} alt={t("screenshot")}
            className="max-h-[480px] w-auto rounded-xl border border-line" />
          <button className="btn-ghost px-3 py-1.5"
            onClick={() => setScreenshotUrl("")}>{t("cancel")}</button>
        </div>)}

      {legacy.length > 0 && (
        <section className="space-y-3" aria-label={t("legacyQueue")}>
          <h2 className="text-xl font-extrabold">{t("legacyQueue")}</h2>
          {legacy.map((p) => (
            <div key={p.id}
              className="card flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>
                <strong>{p.bookings?.booking_code}</strong> ·{" "}
                {p.bookings?.vendors?.business_name} · {p.bookings?.event_date}
                <br />
                <span className="text-muted">
                  {p.provider} · ref {p.provider_ref ?? "—"} ·{" "}
                  {new Date(p.created_at).toLocaleString()}</span>
              </span>
              <span className="font-extrabold">{pkr(p.amount_pkr)}</span>
              <span className="flex gap-2">
                <button className="btn px-3 py-1.5" disabled={busy === p.id}
                  onClick={() => decideLegacy(p.id, "verify")}>{t("verify")}</button>
                <button className="btn-ghost px-3 py-1.5" disabled={busy === p.id}
                  onClick={() => decideLegacy(p.id, "reject")}>{t("reject")}</button>
              </span>
            </div>))}
        </section>)}

      {decision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog" aria-modal="true"
          aria-label={decision.kind === "verify" ? t("verify") : t("reject")}>
          <div className="card w-full max-w-md space-y-4">
            <h2 className="text-xl font-extrabold">
              {decision.kind === "verify" ? t("verify") : t("reject")}</h2>
            <p className="text-sm text-muted">
              {subTitle(decision.sub)}<br />
              {pkr(decision.sub.amount_pkr)} · {decision.sub.method} ·{" "}
              {decision.sub.txn_reference}</p>
            {decision.kind === "reject" && (
              <label className="block text-sm font-semibold">
                {t("rejectionReason")}
                <textarea value={reason} maxLength={500} rows={3}
                  onChange={(e) => setReason(e.target.value)} /></label>)}
            <label className="block text-sm font-semibold">{t("internalNotes")}
              <textarea value={notes} maxLength={1000} rows={2}
                onChange={(e) => setNotes(e.target.value)} /></label>
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-ghost" onClick={() => setDecision(null)}>
                {t("cancel")}</button>
              <button disabled={busy === decision.sub.id}
                className={decision.kind === "reject"
                  ? "btn bg-red-700 hover:bg-red-800" : "btn"}
                onClick={decide}>
                {decision.kind === "verify" ? t("verify") : t("reject")}</button>
            </div>
          </div>
        </div>)}
    </div>);
}
