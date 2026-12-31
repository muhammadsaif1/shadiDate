"use client";
import { useCallback, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import { useLang } from "@/components/LanguageProvider";
import { payT, type PayKey } from "@/lib/i18n-payments";

interface Destination {
  accountId: string; bankName: string; holderName: string;
  iban: string | null; ibanRaw: string | null; accountNumber: string | null;
}
interface AccountOption {
  id: string; bankName: string; holderName: string;
  ibanMasked: string | null; isDefault: boolean;
}
interface SubmissionLite {
  id: string; status: string; txn_reference: string; amount_pkr: number;
  rejection_reason: string | null; created_at: string;
}
interface PaymentData {
  kind: "booking" | "premium"; amountPkr: number; vendorName: string | null;
  alreadyVerified: boolean; instructions: string | null;
  accountOptions: AccountOption[]; destination: Destination | null;
  submissions: SubmissionLite[];
}

/**
 * Payment stage (Phase 6): shows the destination bank account (vendor's
 * chosen/default for a booking token, platform's for premium) ONLY to the
 * authorised payer — the API enforces that — with copy buttons, exact
 * amount, instructions, required transaction ID and optional screenshot.
 * Submission stays pending until an admin manually verifies.
 */
export default function PaymentPanel({ bookingId, premiumRequestId, onSubmitted }:
  { bookingId?: string; premiumRequestId?: string; onSubmitted?: () => void }) {
  const { lang } = useLang();
  const t = (k: PayKey) => payT(lang, k);
  const [data, setData] = useState<PaymentData | null>(null);
  const [msg, setMsg] = useState("");
  const [accountId, setAccountId] = useState("");
  const [method, setMethod] = useState("bank");
  const [txn, setTxn] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");

  const query = bookingId
    ? `bookingId=${encodeURIComponent(bookingId)}`
    : `premiumRequestId=${encodeURIComponent(premiumRequestId ?? "")}`;

  const load = useCallback(async (chosenAccountId?: string) => {
    const res = await fetch(`/api/payments?${query}`
      + (chosenAccountId ? `&accountId=${encodeURIComponent(chosenAccountId)}` : ""));
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMsg(d.code === "migration_required" ? t("migrationRequired")
        : d.code === "self_booking" ? t("selfBooking")
        : res.status === 401 ? t("loginRequired")
        : (lang === "ur" && d.errorUr) || d.error || t("somethingWrong"));
      return;
    }
    setData(d);
    setMsg("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, lang]);

  useEffect(() => { load(); }, [load]);

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(""), 2000);
    } catch { /* clipboard unavailable; value is visible to copy manually */ }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    if (txn.trim().length < 3) { setMsg(t("txnIdRequired")); return; }
    setBusy(true); setMsg("");
    try {
      const form = new FormData();
      if (bookingId) form.set("bookingId", bookingId);
      if (premiumRequestId) form.set("premiumRequestId", premiumRequestId);
      if (data.destination) form.set("accountId", data.destination.accountId);
      form.set("method", method);
      form.set("txnReference", txn.trim());
      form.set("amountPkr", String(data.amountPkr));
      if (screenshot) form.set("screenshot", screenshot);
      const res = await fetch("/api/payments", { method: "POST", body: form });
      const d = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(d.code === "migration_required" ? t("migrationRequired")
          : d.code === "duplicate_txn" ? t("duplicateTxn")
          : d.code === "amount_mismatch" ? t("amountMismatch")
          : d.error || t("somethingWrong"));
      setTxn(""); setScreenshot(null);
      await load(accountId || undefined);
      onSubmitted?.();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); }
  }

  if (!data) return (
    <section className="card space-y-3" aria-label={t("payTokenTitle")}>
      <p role="status" className="text-sm font-semibold">{msg || t("loading")}</p>
    </section>);

  const pending = data.submissions.find((s) => s.status === "pending");
  const verified = data.alreadyVerified
    || data.submissions.some((s) => s.status === "verified");
  const lastRejected = !pending && !verified
    ? data.submissions.find((s) => s.status === "rejected") : undefined;
  const dest = data.destination;

  return (
    <section className="card space-y-4" aria-label={data.kind === "booking" ? t("payTokenTitle") : t("payPremiumTitle")}>
      <h2 className="text-xl font-extrabold">
        {data.kind === "booking" ? t("payTokenTitle") : t("payPremiumTitle")}
      </h2>
      <p className="text-lg">{t("amountToPay")}: <strong>{pkr(data.amountPkr)}</strong>
        {data.vendorName && <> · {t("vendor")}: <strong>{data.vendorName}</strong></>}
      </p>

      {verified && (
        <p role="status" className="alert-success">
          <strong>{t("verifiedTitle")}.</strong> {t("verifiedBody")}
        </p>)}
      {pending && (
        <p role="status" className="alert-info">
          <strong>{t("pendingTitle")}.</strong> {t("pendingBody")}
          <br />{t("txnId")}: {pending.txn_reference} · {pkr(pending.amount_pkr)}
        </p>)}
      {lastRejected && (
        <p role="alert" className="alert-warning">
          <strong>{t("rejectedTitle")}.</strong> {t("rejectedBody")}
          {lastRejected.rejection_reason && <><br />{t("reason")}: {lastRejected.rejection_reason}</>}
        </p>)}

      {!verified && !pending && (
        <>
          {data.accountOptions.length > 1 && (
            <label className="block text-sm font-semibold">{t("chooseAccount")}
              <select value={accountId || dest?.accountId || ""}
                onChange={(e) => { setAccountId(e.target.value); load(e.target.value); }}>
                {data.accountOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.bankName} — {a.holderName} {a.ibanMasked ?? ""}
                    {a.isDefault ? ` (${t("defaultAccount")})` : ""}
                  </option>))}
              </select></label>)}
          {dest ? (
            <div className="space-y-2 rounded-xl bg-brand-50 p-4 dark:bg-brand-800">
              <p className="font-bold">{t("payToAccount")}</p>
              <p>{t("bank")}: <strong>{dest.bankName}</strong></p>
              <p>{t("accountHolder")}: <strong>{dest.holderName}</strong></p>
              {dest.iban && (
                <p className="flex flex-wrap items-center gap-2">
                  <span>{t("iban")}: <strong dir="ltr">{dest.iban}</strong></span>
                  <button type="button" className="btn-ghost px-3 py-1 text-sm"
                    onClick={() => copy(dest.ibanRaw ?? dest.iban ?? "", "iban")}>
                    {copied === "iban" ? t("copied") : t("copy")}</button>
                </p>)}
              {dest.accountNumber && (
                <p className="flex flex-wrap items-center gap-2">
                  <span>{t("accountNumber")}: <strong dir="ltr">{dest.accountNumber}</strong></span>
                  <button type="button" className="btn-ghost px-3 py-1 text-sm"
                    onClick={() => copy(dest.accountNumber ?? "", "account")}>
                    {copied === "account" ? t("copied") : t("copy")}</button>
                </p>)}
              <p className="flex flex-wrap items-center gap-2">
                <span>{t("amountToPay")}: <strong>{pkr(data.amountPkr)}</strong></span>
                <button type="button" className="btn-ghost px-3 py-1 text-sm"
                  onClick={() => copy(String(data.amountPkr), "amount")}>
                  {copied === "amount" ? t("copied") : t("copy")}</button>
              </p>
            </div>
          ) : (
            <p role="alert" className="alert-warning">{t("noDestination")}</p>
          )}
          {data.instructions && <p className="text-sm">{data.instructions}</p>}
          <p className="text-sm text-muted">{t("instructions")}</p>
          <p className="text-sm font-semibold">{t("verifyBeforePaying")}</p>

          <form onSubmit={submit} className="space-y-3">
            <label className="block text-sm font-semibold">{t("method")}
              <select value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="bank">{t("methodBank")}</option>
                <option value="easypaisa">{t("methodEasypaisa")}</option>
                <option value="jazzcash">{t("methodJazzcash")}</option>
                <option value="other">{t("methodOther")}</option>
              </select></label>
            <label className="block text-sm font-semibold">{t("txnId")}
              <input value={txn} onChange={(e) => setTxn(e.target.value)}
                maxLength={80} required placeholder={t("txnIdPlaceholder")} /></label>
            <label className="block text-sm font-semibold">{t("screenshot")}
              <input type="file" accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)} />
              <span className="mt-1 block font-normal text-muted">{t("screenshotHelp")}</span>
            </label>
            <button className="btn w-full" disabled={busy || !dest}>
              {busy ? t("submitting") : t("submitPayment")}
            </button>
          </form>
        </>
      )}
      {msg && <p role="alert" className="alert-error">{msg}</p>}
    </section>);
}
