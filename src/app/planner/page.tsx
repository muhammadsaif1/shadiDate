"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { pkr } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { mapApiError } from "@/lib/i18n";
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
  const { toast } = useToast(); const { t, lang } = useLang();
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
      if (!res.ok) throw new Error(d?.error ? mapApiError(lang, d.error) : t("saveFailed"));
      return d?.item ?? {};
    } catch {
      toast(t("saveFailed"), "error");
      return null;
    }
  }
  async function remove(kind: "checklist" | "budget" | "guest", id: string) {
    if (!isUuid(id)) return;
    try {
      const res = await fetch("/api/planner", { method: "DELETE",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id }) });
      if (!res.ok) throw new Error();
    } catch { toast(t("removeFailed"), "error"); }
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
    if (added.length) toast(t("starterAdded"), "success");
  }

  const bs = useMemo(() => budgetSummary(budget), [budget]);
  const cp = useMemo(() => checklistProgress(checks), [checks]);
  const gp = useMemo(() => guestPlan(guests, { perGuestPkr: Number(perGuest) || 0 }), [guests, perGuest]);
  const num = (v: string) => Math.max(0, Number(v) || 0);

  if (state === "loading")
    return <div className="skeleton h-64" aria-busy="true" aria-label={t("loadingPlanner")} />;

  if (state === "signed-out" || state === "error") return (
    <div className="card mx-auto max-w-xl space-y-3 text-center">
      <h1 className="text-2xl font-extrabold">{t("weddingPlanner")}</h1>
      {state === "error"
        ? <p className="alert-error">{t("plannerLoadFailed")}</p>
        : <p className="text-muted">
            {t("plannerLoginBody")}
          </p>}
      <div className="flex flex-wrap justify-center gap-3">
        <Link className="btn" href="/login">{t("login")}</Link>
        <Link className="btn-ghost" href="/register">{t("createAccount")}</Link>
      </div>
    </div>);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">{t("weddingPlanner")}</h1>
        <p className="mt-1 text-muted">{t("plannerSub")}</p>
      </div>

      <section className="card" aria-label={t("checklist")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold">{t("checklist")}</h2>
          <span className="chip">{cp.done}/{cp.total} · {cp.pct}%</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-800" role="progressbar"
          aria-valuenow={cp.pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("checklistProgress")}>
          <div className="h-full bg-gradient-to-r from-brand-600 to-gold-500 transition-all" style={{ width: `${cp.pct}%` }} />
        </div>
        {checks.length === 0 && (
          <div className="mt-4 text-center">
            <p className="text-sm text-muted">{t("noTasks")}</p>
            <button type="button" className="btn mt-3" disabled={seeding} onClick={seedChecklist}>
              {seeding ? t("adding") : t("addStarter")}</button>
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
              <button type="button" aria-label={t("removeItemAria", { title: c.title })}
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
            toast(t("addedChecklist"), "success");
          } }}>
          <label className="sr-only" htmlFor="new-check">{t("newCheckLabel")}</label>
          <input id="new-check" value={newCheck} onChange={(e) => setNewCheck(e.target.value)} maxLength={160}
            placeholder={t("newCheckPh")} />
          <button className="btn shrink-0">{t("add")}</button>
        </form>
      </section>

      <section className="card" aria-label={t("budgetTracker")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold">{t("budgetTracker")}</h2>
          <span className={bs.overBudget ? "badge-error" : "chip"}>
            {pkr(bs.actualPkr)} / {pkr(bs.plannedPkr)} · {bs.usedPct}%</span>
        </div>
        <p className="mt-1 text-sm text-muted">{budget.length === 0
          ? (t("budgetEmpty"))
          : bs.overBudget
            ? t("overBudget")
            : `${t("remaining")}: ${pkr(bs.remainingPkr)}`}</p>
        <div className="mt-3 space-y-3">
          {budget.map((b, i) => (
            <div key={b.id} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <label className="text-sm font-semibold">{t("category")}
                <input value={b.category} maxLength={60} aria-label={t("categoryN", { count: i + 1 })}
                  onChange={(e) => setBudget(budget.map((x) => x.id === b.id ? { ...x, category: e.target.value } : x))}
                  onBlur={() => void sync({ kind: "budget", id: b.id, category: b.category, plannedPkr: b.plannedPkr, actualPkr: b.actualPkr })} /></label>
              <label className="text-sm font-semibold">{t("plannedRs")}
                <input type="number" min={0} inputMode="numeric" value={b.plannedPkr} aria-label={t("plannedFor", { category: b.category })}
                  onChange={(e) => setBudget(budget.map((x) => x.id === b.id ? { ...x, plannedPkr: num(e.target.value) } : x))}
                  onBlur={() => void sync({ kind: "budget", id: b.id, category: b.category, plannedPkr: b.plannedPkr, actualPkr: b.actualPkr })} /></label>
              <label className="text-sm font-semibold">{t("actualRs")}
                <input type="number" min={0} inputMode="numeric" value={b.actualPkr} aria-label={t("actualFor", { category: b.category })}
                  onChange={(e) => setBudget(budget.map((x) => x.id === b.id ? { ...x, actualPkr: num(e.target.value) } : x))}
                  onBlur={() => void sync({ kind: "budget", id: b.id, category: b.category, plannedPkr: b.plannedPkr, actualPkr: b.actualPkr })} /></label>
              <button type="button" className="btn-ghost min-w-[44px] px-3" aria-label={t("removeItemAria", { title: b.category })}
                onClick={() => { setBudget(budget.filter((x) => x.id !== b.id)); void remove("budget", b.id); }}>✕</button>
            </div>))}
        </div>
        <button type="button" className="btn-ghost mt-3" onClick={async () => {
          const item = await sync({ kind: "budget", category: t("defaultOther"), plannedPkr: 0, actualPkr: 0 });
          if (item?.id) setBudget((prev) => [...prev, { id: item.id!, category: t("defaultOther"), plannedPkr: 0, actualPkr: 0 }]);
        }}>+ {t("addCategory")}</button>
      </section>

      <section className="card" aria-label={t("guestPlanner")}>
        <h2 className="text-xl font-extrabold">{t("guestPlanner")}</h2>
        {guests.length === 0 && (
          <p className="mt-1 text-sm text-muted">{t("guestEmpty")}</p>)}
        <div className="mt-3 space-y-3">
          {guests.map((g) => (
            <div key={g.id} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <label className="text-sm font-semibold">{t("group")}
                <input value={g.name} maxLength={60} aria-label={t("guestGroupName")}
                  onChange={(e) => setGuests(guests.map((x) => x.id === g.id ? { ...x, name: e.target.value } : x))}
                  onBlur={() => void sync({ kind: "guest", id: g.id, name: g.name, invited: g.invited, confirmed: g.confirmed })} /></label>
              <label className="text-sm font-semibold">{t("invited")}
                <input type="number" min={0} inputMode="numeric" value={g.invited} aria-label={t("invitedIn", { group: g.name })}
                  onChange={(e) => setGuests(guests.map((x) => x.id === g.id ? { ...x, invited: num(e.target.value) } : x))}
                  onBlur={() => void sync({ kind: "guest", id: g.id, name: g.name, invited: g.invited, confirmed: g.confirmed })} /></label>
              <label className="text-sm font-semibold">{t("confirmed")}
                <input type="number" min={0} inputMode="numeric" value={g.confirmed} aria-label={t("confirmedIn", { group: g.name })}
                  onChange={(e) => setGuests(guests.map((x) => x.id === g.id ? { ...x, confirmed: num(e.target.value) } : x))}
                  onBlur={() => void sync({ kind: "guest", id: g.id, name: g.name, invited: g.invited, confirmed: g.confirmed })} /></label>
              <button type="button" className="btn-ghost min-w-[44px] px-3" aria-label={t("removeItemAria", { title: g.name })}
                onClick={() => { setGuests(guests.filter((x) => x.id !== g.id)); void remove("guest", g.id); }}>✕</button>
            </div>))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <button type="button" className="btn-ghost" onClick={async () => {
            const item = await sync({ kind: "guest", name: t("defaultGuests"), invited: 0, confirmed: 0 });
            if (item?.id) setGuests((prev) => [...prev, { id: item.id!, name: t("defaultGuests"), invited: 0, confirmed: 0 }]);
          }}>+ {t("addGroup")}</button>
          <label className="text-sm font-semibold">{t("cateringPerGuest")}
            <input type="number" min={0} inputMode="numeric" value={perGuest} placeholder={t("estimatePh")}
              onChange={(e) => setPerGuest(e.target.value)} className="sm:w-44" /></label>
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
          {[[t("invited"), gp.invited], [t("confirmed"), gp.confirmed],
            [t("expectedTurnout"), gp.expected], [t("tablesOf10"), gp.tablesOf10]
          ].map(([label, v]) => (
            <div key={String(label)} className="rounded-xl bg-brand-50 p-3 dark:bg-brand-800">
              {label}<br /><strong className="text-lg">{v}</strong></div>))}
        </div>
        <p className="mt-3 text-sm">{t("cateringEstimate")}: <strong>{pkr(gp.cateringEstimatePkr)}</strong>
          <span className="text-muted"> ({t("turnoutNote")})</span></p>
      </section>
    </div>
  );
}
