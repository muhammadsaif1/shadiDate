"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { pkr } from "@/lib/format";
import {
  dispT, dispStatus, dispCategory, dispError, type DispKey,
} from "@/lib/i18n-disputes";

interface Dispute {
  id: string; bookingCode: string | null; eventDate: string | null;
  vendorName: string; subject: string; category: string; description: string;
  status: string; live: boolean; myRole: string | null;
  adminResponse: string | null; resolution: string | null;
  createdAt: string; resolvedAt: string | null;
}
interface Msg { id: string; body: string; isAdmin: boolean; mine: boolean;
  senderName: string; createdAt: string }
interface AdminDetail {
  bookingCode: string | null; eventDate: string | null;
  bookingStatus: string | null; totalPkr: number | null;
  tokenPkr: number | null; customerName: string; vendorName: string;
  vendorSlug: string | null; vendorOwnerName: string; openedByName: string;
  activity: { id: string; at: string; kind: string; note: string | null;
    actor: string }[];
}
const fmt = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(lang === "ur" ? "ur-PK" : [], {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function DisputeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const { lang } = useLang();
  const t = useCallback((k: DispKey) => dispT(lang, k), [lang]);
  const [dispute, setDispute] = useState<Dispute | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [evidence, setEvidence] = useState<{ name: string; url: string | null }[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminDetail, setAdminDetail] = useState<AdminDetail | null>(null);
  const [allowedNext, setAllowedNext] = useState<string[]>([]);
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
      if (!r.ok) { setError(dispError(lang, d, "detailLoadFailed")); return; }
      setError(""); setDispute(d.dispute); setMessages(d.messages ?? []);
      setEvidence(d.evidence ?? []); setIsAdmin(Boolean(d.isAdmin));
      setAdminDetail(d.adminDetail ?? null);
      setAllowedNext(d.allowedNextStatuses ?? []);
      setAdminStatus(d.dispute?.status === "open" ? "under_review"
        : d.dispute?.status ?? "under_review");
      setResolution(d.dispute?.resolution ?? "");
    } catch { setError(t("detailLoadFailed")); }
  }, [id, lang, t]);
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
      if (!r.ok) { toast(dispError(lang, d, "replyFailed")); return; }
      setDraft(""); load();
    } catch { toast(t("replyFailed")); }
    finally { setBusy(false); }
  }
  async function uploadEvidence(f: File | null) {
    if (!f || busy) return;
    if (f.size > 5 * 1024 * 1024) { toast(t("evidenceTooBig")); return; }
    setBusy(true);
    try {
      const form = new FormData(); form.append("file", f);
      const r = await fetch(`/api/disputes/${id}/evidence`,
        { method: "POST", body: form });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(dispError(lang, d, "evidenceFailed")); return; }
      toast(t("evidenceAttached")); load();
    } catch { toast(t("evidenceFailed")); }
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
      if (!r.ok) { toast(dispError(lang, d, "updateFailed")); return; }
      toast(t("updated")); setAdminResponse(""); load();
    } catch { toast(t("updateFailed")); }
    finally { setBusy(false); }
  }

  const live = Boolean(dispute?.live);
  const awaitingMe = dispute && !isAdmin && (
    (dispute.status === "awaiting_user" && dispute.myRole !== "vendor")
    || (dispute.status === "awaiting_vendor" && dispute.myRole === "vendor"));
  const awaitingOther = dispute && !awaitingMe
    && ["awaiting_user", "awaiting_vendor"].includes(dispute.status);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={isAdmin ? "/admin/disputes" : "/disputes"}
        className="text-sm font-bold text-brand-700">{t("backToList")}</Link>
      {error && (
        <div role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          <p>{error}</p>
          <button type="button" className="btn-ghost mt-2 px-3 py-1.5" onClick={load}>
            {t("retry")}</button>
        </div>)}
      {!dispute && !error && <div className="skeleton h-48" aria-label={t("loading")} />}
      {dispute && (
        <>
          <section className="card space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h1 className="min-w-0 break-words text-2xl font-extrabold">{dispute.subject}</h1>
              <span className="chip">{dispStatus(lang, dispute.status)}</span>
            </div>
            <p className="text-sm text-muted">
              {dispute.vendorName}
              {dispute.bookingCode ? ` · ${t("booking")} ${dispute.bookingCode}` : ""}
              {dispute.eventDate ? ` · ${t("event")} ${dispute.eventDate}` : ""}
              {` · ${t("category")}: ${dispCategory(lang, dispute.category)}`}
              {` · ${t("opened")} ${fmt(dispute.createdAt, lang)}`}
            </p>
            <p className="whitespace-pre-wrap break-words text-sm">{dispute.description}</p>
            {awaitingMe && (
              <p role="status" className="rounded-lg border border-line bg-raised px-3 py-2 text-sm font-semibold">
                {t("awaitingYou")}</p>)}
            {awaitingOther && !isAdmin && (
              <p role="status" className="text-sm text-muted">{t("awaitingOther")}</p>)}
            {dispute.adminResponse && (
              <p className="rounded-lg border border-line bg-raised px-3 py-2 text-sm">
                <strong>{t("adminResponse")}:</strong> {dispute.adminResponse}</p>)}
            {dispute.resolution && (
              <p className="alert-success rounded-lg border border-line bg-raised px-3 py-2 text-sm">
                <strong>{t("resolution")}:</strong> {dispute.resolution}</p>)}
            <div>
              <h2 className="text-sm font-extrabold">{t("evidence")}</h2>
              {evidence.length === 0
                ? <p className="text-sm text-muted">{t("noEvidence")}</p>
                : <ul className="mt-1 space-y-1 text-sm">
                    {evidence.map((e, i) => (
                      <li key={i}>{e.url
                        ? <a className="font-bold text-brand-700 underline"
                            href={e.url} target="_blank" rel="noreferrer">
                            📎 {e.name}</a>
                        : `📎 ${e.name} (${t("linkUnavailable")})`}</li>))}
                  </ul>}
              {live && (
                <label className="btn-ghost mt-2 cursor-pointer">
                  {t("attachEvidence")}
                  <input type="file" className="hidden"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => uploadEvidence(e.target.files?.[0] ?? null)} />
                </label>)}
            </div>
          </section>

          {isAdmin && adminDetail && (
            <section className="card space-y-2" aria-label={t("transaction")}>
              <h2 className="text-lg font-extrabold">{t("transaction")}</h2>
              <dl className="grid gap-1 text-sm sm:grid-cols-2">
                <div><dt className="font-semibold">{t("booking")}</dt>
                  <dd>{adminDetail.bookingCode ?? "-"} · {adminDetail.eventDate ?? "-"}</dd></div>
                <div><dt className="font-semibold">{t("bookingStatus")}</dt>
                  <dd>{adminDetail.bookingStatus ?? "-"}</dd></div>
                <div><dt className="font-semibold">{t("total")} / {t("token")}</dt>
                  <dd>{adminDetail.totalPkr != null ? pkr(adminDetail.totalPkr) : "-"}
                    {" / "}{adminDetail.tokenPkr != null ? pkr(adminDetail.tokenPkr) : "-"}</dd></div>
                <div><dt className="font-semibold">{t("customer")}</dt>
                  <dd>{adminDetail.customerName}</dd></div>
                <div><dt className="font-semibold">{t("vendor")}</dt>
                  <dd>{adminDetail.vendorName} ({adminDetail.vendorOwnerName})</dd></div>
                <div><dt className="font-semibold">{t("opened")}</dt>
                  <dd>{adminDetail.openedByName}</dd></div>
              </dl>
              <h3 className="pt-2 text-sm font-extrabold">{t("activity")}</h3>
              {adminDetail.activity.length === 0
                ? <p className="text-sm text-muted">{t("noActivity")}</p>
                : <ul className="space-y-1 text-sm">
                    {adminDetail.activity.map((a) => (
                      <li key={a.id} className="flex flex-wrap gap-x-2">
                        <span className="text-muted">{fmt(a.at, lang)}</span>
                        <strong>{a.kind}</strong><span>{a.actor}</span>
                        {a.note && <span className="min-w-0 break-words text-muted">{a.note}</span>}
                      </li>))}
                  </ul>}
            </section>)}

          <section className="card space-y-3" aria-label={t("timeline")}>
            <h2 className="text-lg font-extrabold">{t("timeline")}</h2>
            {messages.length === 0 && (
              <p className="text-sm text-muted">{t("noReplies")}</p>)}
            {messages.map((m) => (
              <div key={m.id} className={`rounded-xl border border-line p-3 text-sm ${
                m.isAdmin ? "bg-brand-100 dark:bg-brand-800" : ""}`}>
                <p className="font-bold">{m.mine ? t("you") : m.senderName}
                  {m.isAdmin && <span className="chip ms-2">{t("support")}</span>}
                  <span className="ms-2 text-xs font-normal text-muted">
                    {fmt(m.createdAt, lang)}</span></p>
                <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
              </div>))}
            {live ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <textarea value={draft} rows={2} maxLength={2000}
                  aria-label={t("reply")} placeholder={t("replyPlaceholder")}
                  onChange={(e) => setDraft(e.target.value)} />
                <button type="button" className="btn shrink-0" onClick={reply}
                  disabled={busy || !draft.trim()}>
                  {busy ? t("sending") : t("reply")}</button>
              </div>
            ) : <p className="text-sm text-muted">{t("closedNote")}</p>}
          </section>

          {isAdmin && (
            <section className="card space-y-3" aria-label={t("adminDecision")}>
              <h2 className="text-lg font-extrabold">{t("adminDecision")}</h2>
              <p className="text-sm text-muted">{t("requestInfoHint")}</p>
              <label className="block text-sm font-semibold">{t("statusLabel")}
                <select value={adminStatus}
                  onChange={(e) => setAdminStatus(e.target.value)}>
                  {(allowedNext.length ? allowedNext
                    : [dispute.status]).map((v) =>
                    <option key={v} value={v}>{dispStatus(lang, v)}</option>)}
                </select></label>
              <label className="block text-sm font-semibold">
                {t("responseToParties")}
                <textarea value={adminResponse} rows={3} maxLength={4000}
                  onChange={(e) => setAdminResponse(e.target.value)} /></label>
              <label className="block text-sm font-semibold">
                {t("resolutionLabel")}
                <textarea value={resolution} rows={2} maxLength={4000}
                  onChange={(e) => setResolution(e.target.value)} /></label>
              <button type="button" className="btn" onClick={adminSave}
                disabled={busy}>{busy ? t("saving") : t("saveDecision")}</button>
            </section>)}
        </>)}
    </div>
  );
}
