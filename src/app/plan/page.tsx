"use client";
import Link from "next/link";
import { useState } from "react";
import { CITIES } from "@/lib/reference";
import { pkr } from "@/lib/format";
import { useLang } from "@/components/LanguageProvider";
import { categoryName, cityName, mapApiError } from "@/lib/i18n";
interface Plan { lines: { category: string; share: number; amountPkr: number; tip: string }[];
  tokenPkr: number; perGuestPkr: number; note: string; aiNote?: string;
  recommendations: { slug: string; name: string; category: string; pricePkr: number; reasons: string[] }[] }
export default function PlanPage() {
  const { t, lang } = useLang();
  const [form, setForm] = useState({ totalPkr: "", guests: "", city: "Hyderabad", date: "", events: "" });
  const [plan, setPlan] = useState<Plan | null>(null);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    try {
      const res = await fetch("/api/ai/budget", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ totalPkr: Number(form.totalPkr), guests: Number(form.guests),
          city: form.city, date: form.date || undefined,
          events: form.events.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ? mapApiError(lang, data.error) : t("plannerFailed"));
      setPlan(data);
    } catch (err) { setMsg(err instanceof Error ? err.message : t("plannerFailed")); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-extrabold">{t("planTitle")}</h1>
        <p className="mt-1 text-muted">{t("planSub")}</p></div>
      <form onSubmit={submit} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-semibold">{t("totalBudget")}
          <input type="number" required min={10000} step={10000} value={form.totalPkr} onChange={set("totalPkr")} placeholder={t("totalBudgetPh")} /></label>
        <label className="text-sm font-semibold">{t("guests")}
          <input type="number" required min={10} max={10000} value={form.guests} onChange={set("guests")} placeholder={t("guestsPh")} /></label>
        <label className="text-sm font-semibold">{t("city")}
          <select value={form.city} onChange={set("city")}>{CITIES.map((c) => <option key={c} value={c}>{cityName(lang, c)}</option>)}</select></label>
        <label className="text-sm font-semibold">{t("dateOptional")}
          <input type="date" value={form.date} onChange={set("date")} /></label>
        <label className="text-sm font-semibold sm:col-span-2">{t("events")}
          <input value={form.events} onChange={set("events")} maxLength={120} placeholder={t("eventsPh")} /></label>
        <button className="btn sm:col-span-2 lg:col-span-3" disabled={busy}>{busy ? t("planning") : t("planMyBudget")}</button>
        {msg && <p role="alert" className="alert-error sm:col-span-2 lg:col-span-3">{msg}</p>}
      </form>
      {plan && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card" aria-label={t("budgetSplit")}>
            <h2 className="mb-3 text-xl font-extrabold">{t("budgetSplit")}</h2>
            <div className="space-y-3">
              {plan.lines.map((l) => (
                <div key={l.category}>
                  <div className="flex justify-between text-sm"><strong>{categoryName(lang, l.category)}</strong>
                    <span>{pkr(l.amountPkr)} · {Math.round(l.share * 100)}%</span></div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-800">
                    <div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-gold-500" style={{ width: `${l.share * 100}%` }} /></div>
                  <p className="mt-1 text-xs text-muted">{l.tip}</p>
                </div>))}
            </div>
            <p className="mt-4 text-sm">{t("tokenAcross")} <strong>{pkr(plan.tokenPkr)}</strong>
              {" "}· {t("perGuest")} <strong>{pkr(plan.perGuestPkr)}</strong></p>
            <p className="mt-2 text-sm text-muted">{plan.aiNote ?? plan.note}</p>
          </section>
          <section className="card" aria-label={t("recommendedVendors")}>
            <h2 className="mb-3 text-xl font-extrabold">{t("matchedVendors")}</h2>
            <div className="space-y-3">
              {plan.recommendations.map((r) => (
                <div key={r.slug} className="rounded-xl border border-line p-3">
                  <Link className="font-bold text-brand-700 dark:text-brand-100" href={`/vendors/${r.slug}`}>{r.name}</Link>
                  <p className="text-sm text-muted">{categoryName(lang, r.category)} · {t("fromPrice", { price: pkr(r.pricePkr) })}</p>
                  <p className="text-xs text-muted">{r.reasons.join(" · ")}</p>
                </div>))}
              {!plan.recommendations.length && <p className="text-sm text-muted">{t("noMatched")}</p>}
            </div>
          </section>
        </div>)}
    </div>);
}
