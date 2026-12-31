"use client";
import { useMemo, useState } from "react";
import { useLang } from "./LanguageProvider";
export default function AvailabilityCalendar({ blockedDates, bookedDates = [], selected, onSelect }:
  { blockedDates: string[]; bookedDates?: string[]; selected?: string; onSelect?: (d: string) => void }) {
  const { t, lang } = useLang();
  const [offset, setOffset] = useState(0);
  const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + offset);
  const year = base.getFullYear(), month = base.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const firstDow = new Date(year, month, 1).getDay();
  const today = new Date().toISOString().slice(0, 10);
  const cells = useMemo(() => Array.from({ length: firstDow + days }, (_, i) => i < firstDow ? null : i - firstDow + 1), [firstDow, days]);
  const iso = (d: number) => `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return (
    <div className="card">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label={t("prevMonth")} className="btn-ghost min-h-[40px] px-3 py-1" onClick={() => setOffset((o) => Math.max(0, o - 1))}><span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span></button>
        <strong>{base.toLocaleString(lang === "ur" ? "ur-PK" : "en", { month: "long", year: "numeric" })}</strong>
        <button type="button" aria-label={t("nextMonth")} className="btn-ghost min-h-[40px] px-3 py-1" onClick={() => setOffset((o) => Math.min(12, o + 1))}><span aria-hidden="true" className="inline-block rtl:-scale-x-100">→</span></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-sm">
        {[0,1,2,3,4,5,6].map((d) => <div key={d} className="py-1 font-bold text-muted">{new Date(2024, 0, 7 + d).toLocaleDateString(lang === "ur" ? "ur-PK" : "en", { weekday: "short" })}</div>)}
        {cells.map((d, i) => {
          if (d === null) return <div key={i} />;
          const date = iso(d);
          const booked = bookedDates.includes(date), blocked = blockedDates.includes(date), past = date < today;
          const disabled = booked || blocked || past;
          return (
            <button type="button" key={i} disabled={disabled} onClick={() => onSelect?.(date)}
              aria-label={t(booked ? "dateBooked" : blocked ? "dateBlocked" : past ? "datePast" : "dateAvailable", { date })}
              className={`ltr min-h-[40px] rounded-lg py-2 transition ${disabled
                ? "bg-red-100 text-red-400 line-through dark:bg-red-950 dark:text-red-500"
                : selected === date ? "bg-brand-600 font-bold text-white"
                : "bg-green-50 hover:bg-green-100 dark:bg-green-950 dark:hover:bg-green-900"}`}>{d}</button>);
        })}
      </div>
      <p className="mt-3 text-xs text-muted">{t("calendarLegend")}</p>
    </div>);
}
