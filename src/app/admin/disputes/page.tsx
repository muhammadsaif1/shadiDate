"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import { useLang } from "@/components/LanguageProvider";
import {
  dispT, dispStatus, dispCategory, dispError, type DispKey,
} from "@/lib/i18n-disputes";

interface DisputeRow {
  id: string; bookingCode: string; vendorName: string; customerName: string;
  openedByName: string; subject: string; category: string; status: string;
  bookingStatus: string; eventDate: string; totalPkr: number; tokenPkr: number;
  evidenceCount: number; resolution: string | null;
  openedAt: string | null; resolvedAt: string | null;
}
const STATUS_FILTERS = ["live", "open", "under_review", "awaiting_user",
  "awaiting_vendor", "resolved", "rejected", "closed", "all"];

/** Admin dispute queue: filter by any status, search code/subject/vendor/
 *  customer. Detail + decision + activity live at /disputes/[id]. */
export default function AdminDisputes() {
  const { lang } = useLang();
  const t = useCallback((k: DispKey) => dispT(lang, k), [lang]);
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("live");
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const load = useCallback(async () => {
    setState("loading");
    try {
      const params = new URLSearchParams({ page: String(page), status: statusFilter });
      if (submittedQuery) params.set("q", submittedQuery);
      const res = await fetch(`/api/admin/disputes?${params}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(dispError(lang, d, "adminLoadFailed"));
        setDisputes([]); setTotal(0); setState("error"); return;
      }
      setDisputes(d.disputes ?? []);
      setTotal(d.total ?? 0);
      setMsg("");
      setState("ready");
    } catch {
      setMsg(t("adminLoadFailed")); setState("error");
    }
  }, [page, statusFilter, submittedQuery, lang, t]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold">{t("adminTitle")}</h1>
      <form className="grid gap-3 sm:grid-cols-[1fr_200px_auto]"
        onSubmit={(e) => { e.preventDefault(); setPage(1); setSubmittedQuery(query.trim()); }}>
        <label className="text-sm font-semibold">{t("searchLabel")}
          <input type="search" placeholder={t("searchPlaceholder")}
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="text-sm font-semibold">{t("statusLabel")}
          <select value={statusFilter}
            onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}>
            {STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {s === "live" ? t("filterLive")
                  : s === "all" ? t("filterAll") : dispStatus(lang, s)}
              </option>))}
          </select>
        </label>
        <button className="btn self-end">{t("search")}</button>
      </form>
      {state === "loading" && (
        <div className="space-y-2" aria-label={t("loading")}>
          {[1, 2].map((i) => <div key={i} className="skeleton h-20" />)}
        </div>)}
      {state === "error" && (
        <div role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          <p>{msg}</p>
          <button type="button" className="btn-ghost mt-2 px-3 py-1.5" onClick={load}>
            {t("retry")}</button>
        </div>)}
      {state === "ready" && disputes.length === 0 && (
        <p className="card text-sm font-semibold">
          {statusFilter === "live" && !submittedQuery
            ? t("adminEmptyLive") : t("adminEmptyFiltered")}</p>)}
      <div className="space-y-3">
        {disputes.map((d) => (
          <div key={d.id} className="card flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <strong>{d.bookingCode}</strong>
              <span className="chip ms-2">{dispStatus(lang, d.status)}</span>
              <p className="truncate text-sm">{d.subject || "-"}</p>
              <p className="text-sm text-muted">
                {t("vendor")}: {d.vendorName} · {t("customer")}: {d.customerName}
                {" · "}{dispCategory(lang, d.category)}
                {" · "}{t("event")} {d.eventDate} · {pkr(d.totalPkr)}
                {" "}({t("token")} {pkr(d.tokenPkr)})
                {" "}· {t("bookingStatus")} {d.bookingStatus}
                {d.evidenceCount > 0
                  ? ` · ${d.evidenceCount} ${t("evidenceCount")}` : ""}
                {d.openedAt
                  ? ` · ${t("opened")} ${new Date(d.openedAt).toLocaleDateString(lang === "ur" ? "ur-PK" : [])}`
                  : ""}
              </p>
              {d.resolution && (
                <p className="break-words text-sm text-muted">
                  {t("resolution")}: {d.resolution}</p>
              )}
            </div>
            <Link href={`/disputes/${d.id}`} className="btn px-3 py-1.5">
              {["resolved", "rejected", "closed"].includes(d.status)
                ? t("view") : t("openResolve")}
            </Link>
          </div>
        ))}
      </div>
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted">{total} {t("pageOf")} {page} {t("of")} {totalPages}</span>
          <span className="flex gap-2">
            <button className="btn-ghost px-3 py-1.5" disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}>{t("previous")}</button>
            <button className="btn-ghost px-3 py-1.5" disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>{t("next")}</button>
          </span>
        </div>
      )}
    </div>
  );
}
