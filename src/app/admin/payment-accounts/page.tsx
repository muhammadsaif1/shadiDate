"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { payT, type PayKey } from "@/lib/i18n-payments";

interface Account {
  id: string; label: string; bankName: string; holderName: string;
  accountMasked: string | null; ibanMasked: string | null;
  instructions: string | null; isDefault: boolean; isActive: boolean;
}
interface Plan {
  code: string; name: string; price_pkr: number; period_days: number;
  featured: boolean; is_active: boolean; perks: string[];
}

/**
 * Admin: platform payment accounts CRUD (masked, encrypted at rest) +
 * premium plan management (prices in DB, editable here).
 */
export default function AdminPaymentAccounts() {
  const { toast } = useToast();
  const { lang } = useLang();
  const t = (k: PayKey) => payT(lang, k);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState({
    label: "", bankName: "", holderName: "", iban: "",
    accountNumber: "", instructions: "", isDefault: false,
  });
  const [planEdits, setPlanEdits] = useState<Record<string,
    { name: string; pricePkr: string; periodDays: string; isActive: boolean }>>({});
  const [confirmDelete, setConfirmDelete] = useState<Account | null>(null);

  const load = useCallback(async () => {
    const [aRes, pRes] = await Promise.all([
      fetch("/api/admin/payment-accounts"),
      fetch("/api/admin/payment-accounts/plans"),
    ]);
    const a = await aRes.json().catch(() => ({}));
    const p = await pRes.json().catch(() => ({}));
    if (!aRes.ok) {
      setMsg(a.code === "migration_required" ? t("migrationRequired")
        : a.error ?? t("loginRequired"));
    } else {
      setAccounts(a.accounts ?? []);
      setMsg("");
    }
    if (pRes.ok) {
      setPlans(p.plans ?? []);
      setPlanEdits(Object.fromEntries((p.plans ?? []).map((plan: Plan) => [
        plan.code, { name: plan.name, pricePkr: String(plan.price_pkr),
          periodDays: String(plan.period_days), isActive: plan.is_active }])));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  useEffect(() => { load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch("/api/admin/payment-accounts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(d.code === "migration_required" ? t("migrationRequired")
        : d.code === "invalid_iban" ? t("invalidIban")
        : d.code === "invalid_account" ? t("invalidAccount")
        : d.error || t("somethingWrong"));
    return d;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await post(editingId
        ? { action: "update", id: editingId, ...form }
        : { action: "create", ...form });
      toast(t("save") + " ✓");
      setEditingId("");
      setForm({ label: "", bankName: "", holderName: "", iban: "",
        accountNumber: "", instructions: "", isDefault: false });
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); }
  }

  async function act(body: Record<string, unknown>) {
    setBusy(true); setMsg("");
    try { await post(body); await load(); }
    catch (err) {
      setMsg(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); setConfirmDelete(null); }
  }

  async function savePlan(plan: Plan) {
    const edit = planEdits[plan.code];
    if (!edit) return;
    setBusy(true); setMsg("");
    try {
      const res = await fetch("/api/admin/payment-accounts/plans", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: plan.code, name: edit.name,
          pricePkr: Number(edit.pricePkr), periodDays: Number(edit.periodDays),
          isActive: edit.isActive }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || t("somethingWrong"));
      toast(t("savePlan") + " ✓");
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">{t("platformAccountsTitle")}</h1>
        <Link className="btn-ghost" href="/admin/payments">
          {t("adminPaymentsTitle")}</Link>
      </div>
      <p className="text-sm text-muted">{t("platformAccountsHelp")}</p>
      {msg && <p role="alert" className="card text-sm font-semibold">{msg}</p>}

      <section className="card space-y-3" aria-label={t("platformAccountsTitle")}>
        {accounts.length === 0 && !msg && (
          <p className="text-sm font-semibold">{t("noDestination")}</p>)}
        {accounts.map((a) => (
          <div key={a.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
            <span>
              <strong>{a.label}</strong> · {a.bankName} · {a.holderName}
              {a.isDefault && <span className="chip ml-2">{t("defaultAccount")}</span>}
              <span className="chip ml-2">{a.isActive ? t("active") : t("inactive")}</span>
              <br />
              <span className="text-muted">
                {a.ibanMasked ? `IBAN ${a.ibanMasked}` : ""}
                {a.accountMasked ? ` · ${a.accountMasked}` : ""}
                {a.instructions ? ` · ${a.instructions}` : ""}
              </span>
            </span>
            <span className="flex flex-wrap gap-2">
              {!a.isDefault && a.isActive && (
                <button className="btn-ghost px-3 py-1.5" disabled={busy}
                  onClick={() => act({ action: "update", id: a.id, isDefault: true })}>
                  {t("setDefault")}</button>)}
              <button className="btn-ghost px-3 py-1.5" disabled={busy}
                onClick={() => {
                  setEditingId(a.id);
                  setForm({ label: a.label, bankName: a.bankName,
                    holderName: a.holderName, iban: "", accountNumber: "",
                    instructions: a.instructions ?? "", isDefault: a.isDefault });
                }}>{t("editAccount")}</button>
              <button className="btn-ghost px-3 py-1.5" disabled={busy}
                onClick={() => act({ action: "update", id: a.id, isActive: !a.isActive })}>
                {a.isActive ? t("deactivate") : t("activate")}</button>
              <button className="btn-ghost px-3 py-1.5" disabled={busy}
                onClick={() => setConfirmDelete(a)}>{t("delete")}</button>
            </span>
          </div>))}
      </section>

      <form onSubmit={save} className="card space-y-3"
        aria-label={editingId ? t("editAccount") : t("addPlatformAccount")}>
        <h2 className="text-xl font-extrabold">
          {editingId ? t("editAccount") : t("addPlatformAccount")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">{t("label")}
            <input value={form.label} required minLength={2} maxLength={80}
              onChange={(e) => setForm({ ...form, label: e.target.value })} /></label>
          <label className="text-sm font-semibold">{t("bankName")}
            <input value={form.bankName} required minLength={2} maxLength={80}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></label>
          <label className="text-sm font-semibold">{t("holderName")}
            <input value={form.holderName} required minLength={2} maxLength={120}
              onChange={(e) => setForm({ ...form, holderName: e.target.value })} /></label>
          <label className="text-sm font-semibold">{t("iban")}
            <input value={form.iban} dir="ltr" maxLength={40} required={!editingId}
              placeholder={editingId ? "PK•• •••• •••• (blank = keep current)" : "PK00 BANK 0000 0000 0000 0000"}
              onChange={(e) => setForm({ ...form, iban: e.target.value })} />
            <span className="mt-1 block font-normal text-muted">{t("ibanHelp")}</span>
          </label>
          <label className="text-sm font-semibold">{t("accountNumberOptional")}
            <input value={form.accountNumber} dir="ltr" maxLength={40}
              onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} /></label>
          <label className="text-sm font-semibold">{t("instructionsOptional")}
            <input value={form.instructions} maxLength={500}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="h-5 w-5" checked={form.isDefault}
              onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
            {t("makeDefault")}
          </label>
        </div>
        <span className="flex gap-2">
          <button className="btn" disabled={busy}>
            {busy ? t("saving") : t("save")}</button>
          {editingId && (
            <button type="button" className="btn-ghost" onClick={() => {
              setEditingId("");
              setForm({ label: "", bankName: "", holderName: "", iban: "",
                accountNumber: "", instructions: "", isDefault: false });
            }}>{t("cancel")}</button>)}
        </span>
      </form>

      <section className="card space-y-4" aria-label={t("planManagement")}>
        <h2 className="text-xl font-extrabold">{t("planManagement")}</h2>
        {plans.map((plan) => {
          const edit = planEdits[plan.code];
          if (!edit) return null;
          const set = (patch: Partial<typeof edit>) =>
            setPlanEdits((prev) => ({ ...prev,
              [plan.code]: { ...prev[plan.code], ...patch } }));
          return (
            <div key={plan.code} className="space-y-3 rounded-xl border border-line p-3">
              <p className="text-sm">
                <strong>{plan.code}</strong> · {pkr(plan.price_pkr)} /{" "}
                {plan.period_days} {t("perDays")}
                {plan.featured ? " · Featured" : ""}
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-sm font-semibold">{t("planName")}
                  <input value={edit.name} maxLength={80}
                    onChange={(e) => set({ name: e.target.value })} /></label>
                <label className="text-sm font-semibold">{t("planPrice")}
                  <input type="number" min={0} value={edit.pricePkr}
                    onChange={(e) => set({ pricePkr: e.target.value })} /></label>
                <label className="text-sm font-semibold">{t("planPeriod")}
                  <input type="number" min={0} max={730} value={edit.periodDays}
                    onChange={(e) => set({ periodDays: e.target.value })} /></label>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" className="h-5 w-5" checked={edit.isActive}
                    onChange={(e) => set({ isActive: e.target.checked })} />
                  {t("planActive")}
                </label>
              </div>
              <button className="btn" disabled={busy}
                onClick={() => savePlan(plan)}>{t("savePlan")}</button>
            </div>);
        })}
      </section>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog" aria-modal="true" aria-label={t("delete")}>
          <div className="card w-full max-w-md space-y-4">
            <h2 className="text-xl font-extrabold">{t("delete")}</h2>
            <p className="text-sm text-muted">
              {confirmDelete.label} · {confirmDelete.ibanMasked ?? ""}<br />
              {t("confirmDeleteAccount")}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-ghost" onClick={() => setConfirmDelete(null)}>
                {t("cancel")}</button>
              <button className="btn bg-red-700 hover:bg-red-800" disabled={busy}
                onClick={() => act({ action: "delete", id: confirmDelete.id })}>
                {t("delete")}</button>
            </div>
          </div>
        </div>)}
    </div>);
}
