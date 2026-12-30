"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { pkr } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { budgetSummary, checklistProgress, guestPlan, DEFAULT_CHECKLIST } from "@/lib/phase3-logic.mjs";
import type { BudgetItemRow, ChecklistItemRow, GuestGroupRow } from "@/lib/db-types";

interface Check { id: string; title: string; done: boolean }
interface Budget { id: string; category: string; plannedPkr: number; actualPkr: number }
interface Guest { id: string; name: string; invited: number; confirmed: number }
const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/** Wedding planner: checklist + budget tracker + guest planner.
 *  Database only — rows are the signed-in user's own (RLS). Signed-out or
 *  unconfigured shows a sign-in empty state; nothing is stored on-device. */
export default function PlannerPage() {
  const { toast } = useToast(); const { lang } = useLang();
  const ur = lang === "ur";
  const [checks, setChecks] = useState<Check[]>([]);
  const [budget, setBudget] = useState<Budget[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [perGuest, setPerGuest] = useState("");
  const [newCheck, setNewCheck] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "signed-out" | "error">("loading");
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/planner")
      .then(async (r) => {
        if (cancelled) return;
        const d = await r.json().catch(() => null);
        if (r.status === 401 || d?.live === false || d?.authenticated === false) {
          setState("signed-out"); return;
        }
        if (!r.ok || !d) { setState("error"); return; }
        setChecks((d.checklist ?? []).map((c: ChecklistItemRow) => ({ id: c.id, title: c.title, done: c.done })));
        setBudget((d.budget ?? []).map((b: BudgetItemRow) => ({ id: b.id, category: b.category, plannedPkr: b.planned_pkr, actualPkr: b.actual_pkr })));
        setGuests((d.guests ?? []).map((g: GuestGroupRow) => ({ id: g.id, name: g.name, invited: g.invited, confirmed: g.confirmed })));
        setState("ready");
      })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, []);

  async function sync(body: Record<string, unknown>): Promise<{ id?: string } | null> {
    try {
      const res = await fetch("/api/planner", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.status === 401) { setState("signed-out"); return null; }
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Could not save");
      return d?.item ?? {};
    } catch {
      toast(ur ? "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں" : "Could not save — please try again", "error");
      return null;
    }
  }
  async function remove(kind: "checklist" | "budget" | "guest", id: string) {
    if (!isUuid(id)) return;
    try {
      const res = await fetch("/api/planner", { method: "DELETE",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id }) });
      if (!res.ok) throw new Error();
    } catch { toast(ur ? "حذف نہیں ہو سکا" : "Could not remove — please try again", "error"); }
  }
  async function seedChecklist() {
    setSeeding(true);
    const added: Check[] = [];
    for (const title of DEFAULT_CHECKLIST) {
      const item = await sync({ kind: "checklist", title, done: false });
      if (item?.id) added.push({ id: item.id, title, done: false });
    }
    setChecks((prev) => [...prev, ...added]);
    setSeeding(false);
    if (added.length) toast(ur ? "چیک لسٹ تیار ہے" : "Starter checklist added", "success");
  }

  const bs = useMemo(() => budgetSummary(budget), [budget]);
  const cp = useMemo(() => checklistProgress(checks), [checks]);
  const gp = useMemo(() => guestPlan(guests, { perGuestPkr: Number(perGuest) || 0 }), [guests, perGuest]);
  const num = (v: string) => Math.max(0, Number(v) || 0);

  if (state === "loading")
    return <div className="skeleton h-64" aria-busy="true" aria-label="Loading planner" />;

  if (state === "signed-out" || state === "error") return (
    <div className="card mx-auto max-w-xl space-y-3 text-center">
      <h1 className="text-2xl font-extrabold">{ur ? "شادی پلانر" : "Wedding planner"}</h1>
      {state === "error"
        ? <p className="alert-error">Your planner could not be loaded right now. Please try again shortly.</p>
        : <p className="text-muted">
            {ur ? "اپنی چیک لسٹ، بجٹ اور مہمانوں کی فہرست محفوظ کرنے کے لیے لاگ ان کریں — یہ آپ کے اکاؤنٹ میں محفوظ رہتی ہے۔"
              : "Login to keep your checklist, budget and guest list saved safely in your account, on any device."}
          </p>}
      <div className="flex flex-wrap justify-center gap-3">
        <Link className="btn" href="/login">{ur ? "لاگ ان" : "Login"}</Link>
        <Link className="btn-ghost" href="/register">{ur ? "اکاؤنٹ بنائیں" : "Create account"}</Link>
      </div>
    </div>);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">{ur ? "شادی پلانر" : "Wedding planner"}</h1>
        <p className="mt-1 text-muted">{ur
          ? "چیک لسٹ، بجٹ اور مہمان — سب ایک جگہ، آپ کے اکاؤنٹ میں محفوظ۔"
          : "Checklist, budget tracker and guest planner in one place — saved to your account."}</p>
      </div>

      <section className="card" aria-label="Checklist">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold">{ur ? "چیک لسٹ" : "Checklist"}</h2>
          <span className="chip">{cp.done}/{cp.total} · {cp.pct}%</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-800" role="progressbar"
          aria-valuenow={cp.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist progress">
          <div className="h-full bg-gradient-to-r from-brand-600 to-gold-500 transition-all" style={{ width: `${cp.pct}%` }} />
        </div>
        {checks.length === 0 && (
          <div className="mt-4 text-center">
            <p className="text-sm text-muted">{ur ? "ابھی کوئی کام شامل نہیں۔" : "No tasks yet. Start with our simple wedding checklist, then edit it your way."}</p>
            <button type="button" className="btn mt-3" disabled={seeding} onClick={seedChecklist}>
              {seeding ? "Adding…" : ur ? "ابتدائی چیک لسٹ شامل کریں" : "Add starter checklist"}</button>
          </div>)}
        <ul className="mt-3 grid gap-1 sm:grid-cols-2">
          {checks.map((c) => (
            <li key={c.id} className="flex items-center gap-1">
              <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-brand-50 dark:hover:bg-brand-800">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand-600" checked={c.done}
                  onChange={() => { const done = !c.done;
                    setChecks(checks.map((x) => x.id === c.id ? { ...x, done } : x));
                    void sync({ kind: "checklist", id: c.id, title: c.title, done }); }} />
                <span className={c.done ? "text-muted line-through" : ""}>{c.title}</span>
              </label>
              <button type="button" aria-label={`Remove ${c.title}`}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-error-fg hover:bg-error-bg"
                onClick={() => { setChecks(checks.filter((x) => x.id !== c.id)); void remove("checklist", c.id); }}>✕</button>
            </li>))}
        </ul>
        <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault();
          const title = newCheck.trim().slice(0, 160);
          if (!title) return;
          setNewCheck("");
          const item = await sync({ kind: "checklist", title, done: false });
          if (item?.id) {
            setChecks((prev) => [...prev, { id: item.id!, title, done: false }]);
            toast(ur ? "شامل ہو گیا" : "Added to checklist", "success");
          } }}>
          <label className="sr-only" htmlFor="new-check">New checklist item</label>
          <input id="new-check" value={newCheck} onChange={(e) => setNewCheck(e.target.value)} maxLength={160}
            placeholder={ur ? "نیا کام شامل کریں" : "Add a task, e.g. Book mehndi artist"} />
          <button className="btn shrink-0">{ur ? "شامل کریں" : "Add"}</button>
        </form>
      </section>

      <section className="card" aria-label="Budget tracker">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold">{ur ? "بجٹ ٹریکر" : "Budget tracker"}</h2>
          <span className={bs.overBudget ? "badge-error" : "chip"}>
            {pkr(bs.actualPkr)} / {pkr(bs.plannedPkr)} · {bs.usedPct}%</span>
        </div>
        <p className="mt-1 text-sm text-muted">{budget.length === 0
          ? (ur ? "اپنے خرچ کی اقسام شامل کریں، جیسے ہال، فوٹوگرافر، کیٹرنگ۔"
            : "Add your own spending categories — for example hall, photographer, catering — with the amount you plan for each.")
          : bs.overBudget
            ? (ur ? "بجٹ سے زیادہ خرچ ہو گیا ہے" : "Over budget — review actual amounts.")
            : `${ur ? "بقایا" : "Remaining"}: ${pkr(bs.remainingPkr)}`}</p>
        <div className="mt-3 space-y-3">
          {budget.map((b, i) => (
            <div key={b.id} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <label className="text-sm font-semibold">{ur ? "قسم" : "Category"}
                <input value={b.category} maxLength={60} aria-label={`Category ${i + 1}`}
                  onChange={(e) => setBudget(budget.map((x) => x.id === b.id ? { ...x, category: e.target.value } : x))}
                  onBlur={() => void sync({ kind: "budget", id: b.id, category: b.category, plannedPkr: b.plannedPkr, actualPkr: b.actualPkr })} /></label>
              <label className="text-sm font-semibold">{ur ? "منصوبہ (روپے)" : "Planned (Rs)"}
                <input type="number" min={0} inputMode="numeric" value={b.plannedPkr} aria-label={`Planned for ${b.category}`}
                  onChange={(e) => setBudget(budget.map((x) => x.id === b.id ? { ...x, plannedPkr: num(e.target.value) } : x))}
                  onBlur={() => void sync({ kind: "budget", id: b.id, category: b.category, plannedPkr: b.plannedPkr, actualPkr: b.actualPkr })} /></label>
              <label className="text-sm font-semibold">{ur ? "اصل خرچ (روپے)" : "Actual (Rs)"}
                <input type="number" min={0} inputMode="numeric" value={b.actualPkr} aria-label={`Actual for ${b.category}`}
                  onChange={(e) => setBudget(budget.map((x) => x.id === b.id ? { ...x, actualPkr: num(e.target.value) } : x))}
                  onBlur={() => void sync({ kind: "budget", id: b.id, category: b.category, plannedPkr: b.plannedPkr, actualPkr: b.actualPkr })} /></label>
              <button type="button" className="btn-ghost min-w-[44px] px-3" aria-label={`Remove ${b.category}`}
                onClick={() => { setBudget(budget.filter((x) => x.id !== b.id)); void remove("budget", b.id); }}>✕</button>
            </div>))}
        </div>
        <button type="button" className="btn-ghost mt-3" onClick={async () => {
          const item = await sync({ kind: "budget", category: "Other", plannedPkr: 0, actualPkr: 0 });
          if (item?.id) setBudget((prev) => [...prev, { id: item.id!, category: "Other", plannedPkr: 0, actualPkr: 0 }]);
        }}>+ {ur ? "قسم شامل کریں" : "Add category"}</button>
      </section>

      <section className="card" aria-label="Guest planner">
        <h2 className="text-xl font-extrabold">{ur ? "مہمان پلانر" : "Guest planner"}</h2>
        {guests.length === 0 && (
          <p className="mt-1 text-sm text-muted">{ur
            ? "مہمانوں کے گروپ شامل کریں، جیسے خاندان اور دوست۔"
            : "Add guest groups — for example family and friends — to estimate turnout, tables and catering."}</p>)}
        <div className="mt-3 space-y-3">
          {guests.map((g) => (
            <div key={g.id} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <label className="text-sm font-semibold">{ur ? "گروپ" : "Group"}
                <input value={g.name} maxLength={60} aria-label="Guest group name"
                  onChange={(e) => setGuests(guests.map((x) => x.id === g.id ? { ...x, name: e.target.value } : x))}
                  onBlur={() => void sync({ kind: "guest", id: g.id, name: g.name, invited: g.invited, confirmed: g.confirmed })} /></label>
              <label className="text-sm font-semibold">{ur ? "دعوت دیے" : "Invited"}
                <input type="number" min={0} inputMode="numeric" value={g.invited} aria-label={`Invited in ${g.name}`}
                  onChange={(e) => setGuests(guests.map((x) => x.id === g.id ? { ...x, invited: num(e.target.value) } : x))}
                  onBlur={() => void sync({ kind: "guest", id: g.id, name: g.name, invited: g.invited, confirmed: g.confirmed })} /></label>
              <label className="text-sm font-semibold">{ur ? "تصدیق شدہ" : "Confirmed"}
                <input type="number" min={0} inputMode="numeric" value={g.confirmed} aria-label={`Confirmed in ${g.name}`}
                  onChange={(e) => setGuests(guests.map((x) => x.id === g.id ? { ...x, confirmed: num(e.target.value) } : x))}
                  onBlur={() => void sync({ kind: "guest", id: g.id, name: g.name, invited: g.invited, confirmed: g.confirmed })} /></label>
              <button type="button" className="btn-ghost min-w-[44px] px-3" aria-label={`Remove ${g.name}`}
                onClick={() => { setGuests(guests.filter((x) => x.id !== g.id)); void remove("guest", g.id); }}>✕</button>
            </div>))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <button type="button" className="btn-ghost" onClick={async () => {
            const item = await sync({ kind: "guest", name: "Guests", invited: 0, confirmed: 0 });
            if (item?.id) setGuests((prev) => [...prev, { id: item.id!, name: "Guests", invited: 0, confirmed: 0 }]);
          }}>+ {ur ? "گروپ شامل کریں" : "Add group"}</button>
          <label className="text-sm font-semibold">{ur ? "فی مہمان کیٹرنگ (روپے)" : "Catering per guest (Rs)"}
            <input type="number" min={0} inputMode="numeric" value={perGuest} placeholder="Your estimate"
              onChange={(e) => setPerGuest(e.target.value)} className="sm:w-44" /></label>
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
          {[[ur ? "دعوت" : "Invited", gp.invited], [ur ? "تصدیق" : "Confirmed", gp.confirmed],
            [ur ? "متوقع آمد" : "Expected turnout", gp.expected], [ur ? "میزیں (10 فی)" : "Tables of 10", gp.tablesOf10]
          ].map(([label, v]) => (
            <div key={String(label)} className="rounded-xl bg-brand-50 p-3 dark:bg-brand-800">
              {label}<br /><strong className="text-lg">{v}</strong></div>))}
        </div>
        <p className="mt-3 text-sm">{ur ? "کیٹرنگ کا اندازہ" : "Catering estimate"}: <strong>{pkr(gp.cateringEstimatePkr)}</strong>
          <span className="text-muted"> ({ur ? "تصدیق نہ ہو تو 80% آمد فرض کی گئی" : "80% turnout assumed until guests confirm; based on your per-guest estimate"})</span></p>
      </section>
    </div>
  );
}
