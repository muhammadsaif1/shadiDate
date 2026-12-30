"use client";
import { useState } from "react";
import { CITIES, CATEGORIES } from "@/lib/reference";
/** AI package/profile description generator for vendors. */
export default function AiDescriptionTool() {
  const [form, setForm] = useState({ businessName: "", category: CATEGORIES[0], city: CITIES[0], area: "", highlights: "" });
  const [out, setOut] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  async function run() {
    setBusy(true);
    try {
      const res = await fetch("/api/ai/description", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const d = await res.json().catch(() => ({}));
      setOut(d.description ?? d.error ?? "Failed");
    } catch { setOut("Network issue"); } finally { setBusy(false); }
  }
  return (
    <section className="card space-y-3" aria-label="AI description generator">
      <h2 className="text-xl font-extrabold">✨ AI description generator</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <input placeholder="Business name" value={form.businessName} onChange={set("businessName")} maxLength={120} />
        <select value={form.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={form.city} onChange={set("city")}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
        <input placeholder="Area" value={form.area} onChange={set("area")} maxLength={80} />
      </div>
      <input placeholder="Highlights (e.g. 800 guests, AC hall, generator)" value={form.highlights} onChange={set("highlights")} maxLength={500} />
      <button type="button" className="btn" disabled={busy || form.businessName.length < 2} onClick={run}>
        {busy ? "Generating…" : "Generate description"}</button>
      {out && <p className="rounded-xl bg-brand-50 p-3 text-sm dark:bg-brand-800">{out}</p>}
    </section>);
}
