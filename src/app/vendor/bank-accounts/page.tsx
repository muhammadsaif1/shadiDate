"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { useLang } from "@/components/LanguageProvider";
import { payT, type PayKey } from "@/lib/i18n-payments";

interface VendorLite { id: string; business_name: string; status: string }
interface Account {
  id: string; vendorId: string; bankName: string; holderName: string;
  accountMasked: string | null; ibanMasked: string | null; last4: string | null;
  isDefault: boolean; isActive: boolean;
}

/**
 * Vendor bank accounts CRUD (Phase 6). Masked display only; customers see
 * the default account solely at their booking payment stage.
 */
export default function VendorBankAccounts() {
  const { toast } = useToast();
  const { lang } = useLang();
  const t = (k: PayKey) => payT(lang, k);
  const [vendors, setVendors] = useState<VendorLite[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState({
    vendorId: "", bankName: "", holderName: "", iban: "",
    accountNumber: "", isDefault: false,
  });
  const [confirmDelete, setConfirmDelete] = useState<Account | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/bank-accounts");
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMsg(d.code === "migration_required" ? t("migrationRequired")
        : d.error ?? t("loginRequired"));
      return;
    }
    setVendors(d.vendors ?? []);
    setAccounts(d.accounts ?? []);
    setMsg("");
    setForm((f) => ({ ...f, vendorId: f.vendorId || d.vendors?.[0]?.id || "" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  useEffect(() => { load(); }, [load]);

  const vendorName = (id: string) =>
    vendors.find((v) => v.id === id)?.business_name ?? t("vendor");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      const res = editingId
        ? await fetch(`/api/bank-accounts/${editingId}`, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              bankName: form.bankName, holderName: form.holderName,
              iban: form.iban, accountNumber: form.accountNumber,
              isDefault: form.isDefault }) })
        : await fetch("/api/bank-accounts", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(form) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(d.code === "migration_required" ? t("migrationRequired")
          : d.code === "invalid_iban" ? t("invalidIban")
          : d.code === "invalid_account" ? t("invalidAccount")
          : d.error || t("somethingWrong"));
      toast(t("save") + " ✓");
      setEditingId("");
      setForm((f) => ({ ...f, bankName: "", holderName: "", iban: "",
        accountNumber: "", isDefault: false }));
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); }
  }

  async function patch(account: Account, body: Record<string, unknown>) {
    setBusy(true); setMsg("");
    try {
      const res = await fetch(`/api/bank-accounts/${account.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || t("somethingWrong"));
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); }
  }

  async function remove(account: Account) {
    setBusy(true); setMsg("");
    try {
      const res = await fetch(`/api/bank-accounts/${account.id}`,
        { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || t("somethingWrong"));
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); setConfirmDelete(null); }
  }

  function startEdit(account: Account) {
    setEditingId(account.id);
    setForm({ vendorId: account.vendorId, bankName: account.bankName,
      holderName: account.holderName, iban: "", accountNumber: "",
      isDefault: account.isDefault });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">{t("bankAccountsTitle")}</h1>
        <span className="flex gap-2">
          <Link className="btn-ghost" href="/vendor/promotions">{t("promotionsTitle")}</Link>
          <Link className="btn-ghost" href="/vendor">← Vendor desk</Link>
        </span>
      </div>
      <p className="text-sm text-muted">{t("bankAccountsHelp")}</p>
      {msg && <p role="alert" className="card text-sm font-semibold">{msg}</p>}

      <section className="card space-y-3" aria-label={t("bankAccountsTitle")}>
        {accounts.length === 0 && !msg && (
          <p className="text-sm font-semibold">{t("noBankAccounts")}</p>)}
        {accounts.map((a) => (
          <div key={a.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
            <span>
              <strong>{a.bankName}</strong> · {a.holderName}
              {a.isDefault && <span className="chip ml-2">{t("defaultAccount")}</span>}
              <span className="chip ml-2">{a.isActive ? t("active") : t("inactive")}</span>
              <br />
              <span className="text-muted">
                {vendorName(a.vendorId)}
                {a.ibanMasked ? ` · IBAN ${a.ibanMasked}` : ""}
                {a.accountMasked ? ` · ${a.accountMasked}` : ""}
              </span>
            </span>
            <span className="flex flex-wrap gap-2">
              {!a.isDefault && a.isActive && (
                <button className="btn-ghost px-3 py-1.5" disabled={busy}
                  onClick={() => patch(a, { isDefault: true })}>{t("setDefault")}</button>)}
              <button className="btn-ghost px-3 py-1.5" disabled={busy}
                onClick={() => startEdit(a)}>{t("editAccount")}</button>
              <button className="btn-ghost px-3 py-1.5" disabled={busy}
                onClick={() => patch(a, { isActive: !a.isActive })}>
                {a.isActive ? t("deactivate") : t("activate")}</button>
              <button className="btn-ghost px-3 py-1.5" disabled={busy}
                onClick={() => setConfirmDelete(a)}>{t("delete")}</button>
            </span>
          </div>))}
      </section>

      <form onSubmit={save} className="card space-y-3"
        aria-label={editingId ? t("editAccount") : t("addAccount")}>
        <h2 className="text-xl font-extrabold">
          {editingId ? t("editAccount") : t("addAccount")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">{t("vendor")}
            <select value={form.vendorId} disabled={Boolean(editingId)}
              onChange={(e) => setForm({ ...form, vendorId: e.target.value })}>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>{v.business_name} ({v.status})</option>))}
            </select></label>
          <label className="text-sm font-semibold">{t("bankName")}
            <input value={form.bankName} required minLength={2} maxLength={80}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></label>
          <label className="text-sm font-semibold">{t("holderName")}
            <input value={form.holderName} required minLength={2} maxLength={120}
              onChange={(e) => setForm({ ...form, holderName: e.target.value })} /></label>
          <label className="text-sm font-semibold">{t("iban")}
            <input value={form.iban} dir="ltr" maxLength={40}
              required={!editingId}
              placeholder={editingId ? "PK•• •••• •••• (blank = keep current)" : "PK00 BANK 0000 0000 0000 0000"}
              onChange={(e) => setForm({ ...form, iban: e.target.value })} />
            <span className="mt-1 block font-normal text-muted">{t("ibanHelp")}</span>
          </label>
          <label className="text-sm font-semibold">{t("accountNumberOptional")}
            <input value={form.accountNumber} dir="ltr" maxLength={40}
              onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="h-5 w-5" checked={form.isDefault}
              onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
            {t("makeDefault")}
          </label>
        </div>
        <span className="flex gap-2">
          <button className="btn" disabled={busy || !form.vendorId}>
            {busy ? t("saving") : t("save")}</button>
          {editingId && (
            <button type="button" className="btn-ghost" onClick={() => {
              setEditingId("");
              setForm((f) => ({ ...f, bankName: "", holderName: "", iban: "",
                accountNumber: "", isDefault: false }));
            }}>{t("cancel")}</button>)}
        </span>
      </form>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog" aria-modal="true" aria-label={t("delete")}>
          <div className="card w-full max-w-md space-y-4">
            <h2 className="text-xl font-extrabold">{t("delete")}</h2>
            <p className="text-sm text-muted">
              {confirmDelete.bankName} · {confirmDelete.ibanMasked ?? ""}<br />
              {t("confirmDeleteAccount")}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-ghost" onClick={() => setConfirmDelete(null)}>
                {t("cancel")}</button>
              <button className="btn bg-red-700 hover:bg-red-800" disabled={busy}
                onClick={() => remove(confirmDelete)}>{t("delete")}</button>
            </div>
          </div>
        </div>)}
    </div>);
}
