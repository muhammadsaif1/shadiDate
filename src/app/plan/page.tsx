"use client";
import Link from "next/link";
import { useState } from "react";
import { CITIES } from "@/lib/reference";
import { pkr } from "@/lib/format";
interface Plan { lines: { category: string; share: number; amountPkr: number; tip: string }[];
  tokenPkr: number; perGuestPkr: number; note: string; aiNote?: string;
  recommendations: { slug: string; name: string; category: string; pricePkr: number; reasons: string[] }[] }
export default function PlanPage() {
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
      if (!res.ok) throw new Error(data.error ?? "Planner failed");
      setPlan(data);
    } catch (err) { setMsg(err instanceof Error ? err.message : "Planner failed"); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-extrabold">✨ AI wedding budget planner</h1>
        <p className="mt-1 text-muted">Tell us your total budget — we split it by category and match vendors free on your date.</p></div>
      <form onSubmit={submit} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-semibold">Total budget (Rs)
          <input type="number" required min={10000} step={10000} value={form.totalPkr} onChange={set("totalPkr")} placeholder="Your total budget" /></label>
        <label className="text-sm font-semibold">Guests
          <input type="number" required min={10} max={10000} value={form.guests} onChange={set("guests")} placeholder="Expected guests" /></label>
        <label className="text-sm font-semibold">City
          <select value={form.city} onChange={set("city")}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="text-sm font-semibold">Wedding date (optional)
          <input type="date" value={form.date} onChange={set("date")} /></label>
        <label className="text-sm font-semibold sm:col-span-2">Events
          <input value={form.events} onChange={set("events")} maxLength={120} placeholder="e.g. Mehndi, Baraat, Walima" /></label>
        <button className="btn sm:col-span-2 lg:col-span-3" disabled={busy}>{busy ? "Planning…" : "Plan my budget"}</button>
        {msg && <p role="alert" className="alert-error sm:col-span-2 lg:col-span-3">{msg}</p>}
      </form>
      {plan && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card" aria-label="Budget split">
            <h2 className="mb-3 text-xl font-extrabold">Budget split</h2>
            <div className="space-y-3">
              {plan.lines.map((l) => (
                <div key={l.category}>
                  <div className="flex justify-between text-sm"><strong>{l.category}</strong>
                    <span>{pkr(l.amountPkr)} · {Math.round(l.share * 100)}%</span></div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-800">
                    <div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-gold-500" style={{ width: `${l.share * 100}%` }} /></div>
                  <p className="mt-1 text-xs text-muted">{l.tip}</p>
                </div>))}
            </div>
            <p className="mt-4 text-sm">Token needed across vendors (20%): <strong>{pkr(plan.tokenPkr)}</strong>
              {" "}· per guest: <strong>{pkr(plan.perGuestPkr)}</strong></p>
            <p className="mt-2 text-sm text-muted">{plan.aiNote ?? plan.note}</p>
          </section>
          <section className="card" aria-label="Recommended vendors">
            <h2 className="mb-3 text-xl font-extrabold">Matched vendors</h2>
            <div className="space-y-3">
              {plan.recommendations.map((r) => (
                <div key={r.slug} className="rounded-xl border border-line p-3">
                  <Link className="font-bold text-brand-700 dark:text-brand-100" href={`/vendors/${r.slug}`}>{r.name}</Link>
                  <p className="text-sm text-muted">{r.category} · from {pkr(r.pricePkr)}</p>
                  <p className="text-xs text-muted">{r.reasons.join(" · ")}</p>
                </div>))}
              {!plan.recommendations.length && <p className="text-sm text-muted">No matching vendors yet — real vendors are being onboarded city by city. Try another city or date, or check back soon.</p>}
            </div>
          </section>
        </div>)}
    </div>);
}
