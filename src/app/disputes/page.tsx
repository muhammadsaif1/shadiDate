"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { dispT, dispStatus, dispCategory, dispError } from "@/lib/i18n-disputes";

interface DisputeItem {
  id: string; bookingCode: string | null; vendorName: string; subject: string;
  category: string; status: string; live: boolean; createdAt: string;
  openedByMe: boolean; evidenceCount: number;
}
type Filter = "live" | "finished" | "all";

export default function DisputesPage() {
  const { lang } = useLang();
  const t = (k: Parameters<typeof dispT>[1]) => dispT(lang, k);
  const [items, setItems] = useState<DisputeItem[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const load = useCallback(async () => {
    setError("");
    try {
      const r = await fetch("/api/disputes");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(dispError(lang, d, "loadFailed")); setItems(null); return; }
      setItems(d.disputes ?? []);
    } catch { setError(t("loadFailed")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  useEffect(() => { load(); }, [load]);
  const shown = (items ?? []).filter((d) =>
    filter === "all" ? true : filter === "live" ? d.live : !d.live);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-3xl font-extrabold">{t("myDisputes")}</h1>
      <p className="text-sm text-muted">
        {t("intro")}{" "}
        <Link className="font-bold text-brand-700" href="/dashboard">
          {t("dashboard")}</Link>
      </p>
      {error && (
        <div role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          <p>{error}</p>
          <button type="button" className="btn-ghost mt-2 px-3 py-1.5" onClick={load}>
            {t("retry")}</button>
        </div>)}
      {items !== null && items.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("statusLabel")}>
          {([["all", "filterAll"], ["live", "filterLive"],
            ["finished", "filterFinished"]] as const).map(([v, k]) => (
            <button key={v} type="button" aria-pressed={filter === v}
              className={filter === v ? "btn px-3 py-1.5" : "btn-ghost px-3 py-1.5"}
              onClick={() => setFilter(v)}>{t(k)}</button>))}
        </div>)}
      {items === null && !error && (
        <div className="space-y-2" aria-label={t("loading")}>
          {[1, 2].map((i) => <div key={i} className="skeleton h-20" />)}
        </div>)}
      {items !== null && items.length === 0 && (
        <p className="card text-sm text-muted">{t("empty")}</p>)}
      {items !== null && items.length > 0 && shown.length === 0 && (
        <p className="card text-sm text-muted">{t("emptyFiltered")}</p>)}
      <ul className="space-y-2">
        {shown.map((d) => (
          <li key={d.id}>
            <Link href={`/disputes/${d.id}`}
              className="card flex flex-wrap items-center justify-between gap-2 !p-4">
              <span className="min-w-0">
                <strong className="block truncate">{d.subject}</strong>
                <span className="text-sm text-muted">
                  {d.vendorName}{d.bookingCode ? ` · ${d.bookingCode}` : ""} ·{" "}
                  {dispCategory(lang, d.category)} ·{" "}
                  {new Date(d.createdAt).toLocaleDateString(lang === "ur" ? "ur-PK" : [], {
                    day: "numeric", month: "short", year: "numeric" })}
                  {" · "}{d.openedByMe ? t("openedByYou") : t("openedByOther")}
                  {d.evidenceCount > 0
                    ? ` · ${d.evidenceCount} ${t("evidenceCount")}` : ""}
                </span>
              </span>
              <span className="chip">{dispStatus(lang, d.status)}</span>
            </Link>
          </li>))}
      </ul>
    </div>
  );
}
