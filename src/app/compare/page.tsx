"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Vendor } from "@/lib/types";
import { useShortlist } from "@/components/ShortlistProvider";
import { pkr } from "@/lib/format";
import { useLang } from "@/components/LanguageProvider";
import { categoryName, cityName } from "@/lib/i18n";
export default function ComparePage() {
  const { t, lang } = useLang();
  const { slugs, toggle } = useShortlist();
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [date, setDate] = useState("");
  useEffect(() => {
    fetch("/api/vendors").then((r) => r.json()).then((d) => setVendors(d.vendors ?? [])).catch(() => {}).finally(() => setLoaded(true));
  }, []);
  const list = vendors.filter((v) => slugs.includes(v.slug));
  const rows: [string, (v: Vendor) => string][] = [
    [t("category"), (v) => categoryName(lang, v.category)],
    [t("cityArea"), (v) => `${cityName(lang, v.city)} · ${v.area}`],
    [t("rating"), (v) => `★ ${v.rating || t("newVendor")} (${v.reviews})`],
    [t("startingPrice"), (v) => pkr(v.startingPricePkr)],
    [t("token20"), (v) => pkr(Math.round(v.startingPricePkr * 0.2))],
    [t("capacity"), (v) => v.capacity ? t("guestsCount", { count: v.capacity }) : "—"],
    [t("packages"), (v) => String(v.packages.length || 1)],
    [t("freeOnDate"), (v) => !date ? t("pickDate") : (v.blockedDates.includes(date) || v.bookedDates.includes(date) ? t("statusBooked") : t("statusAvailable"))],
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">{t("compareTitle")}</h1>
      <label className="card block max-w-xs text-sm font-semibold">{t("date")}
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      {!loaded
        ? <div className="skeleton h-40" aria-busy="true" aria-label={t("loadingVendors")} />
        : !list.length
        ? <p className="card">{slugs.length ? t("compareEmptyGone") : t("compareEmptyNone")}{t("compareEmptyHint")}<Link className="font-bold text-brand-700 dark:text-brand-100" href="/vendors">{t("browseVendorsArrow")}</Link></p>
        : <div className="max-w-full overflow-x-auto rounded-2xl ring-1 ring-line">
            <table className="w-full min-w-[560px] bg-raised text-sm">
              <thead><tr className="border-b border-line text-start">
                <th className="p-3 text-start"> </th>
                {list.map((v) => (
                  <th key={v.id} className="p-3 text-start">
                    <Link className="font-extrabold text-brand-700 dark:text-brand-100" href={`/vendors/${v.slug}`}>{v.businessName}</Link>
                    <button type="button" onClick={() => toggle(v.slug)} className="ms-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-error-fg" aria-label={t("removeVendorAria", { name: v.businessName })}>✕</button>
                  </th>))}
              </tr></thead>
              <tbody>{rows.map(([label, get]) => (
                <tr key={label} className="border-b border-line/60">
                  <th className="p-3 text-start font-semibold text-muted">{label}</th>
                  {list.map((v) => <td key={v.id} className="p-3">{get(v)}</td>)}
                </tr>))}</tbody>
            </table>
          </div>}
    </div>);
}
