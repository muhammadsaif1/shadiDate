"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import Logo from "@/components/Logo";
import { useLang } from "@/components/LanguageProvider";
import { categoryName, cityName, statusLabel } from "@/lib/i18n";

interface Contract {
  code: string; vendorName: string; vendorSlug: string; city: string; category: string;
  area: string; packageName: string; eventDate: string; guestCount: number | null;
  totalPkr: number; tokenPkr: number; balancePkr: number; discountPkr: number;
  couponCode: string | null; status: string; method: string;
  paymentReference: string | null; paymentStatus: string | null;
  contactPhone: string | null; whatsapp: string | null;
  reminders: { kind: string; remindOn: string; status: string }[]; issuedAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  token_paid: "badge-success", confirmed: "badge-success", completed: "badge-success",
  token_pending: "badge-warning", enquiry: "badge-info",
  cancelled: "badge-error", refunded: "badge-error",
};

export default function ContractPage({ params }: { params: Promise<{ code: string }> }) {
  const { t, lang } = useLang();
  const { code } = use(params);
  const [b, setB] = useState<Contract | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "login" | "missing" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/bookings?code=${encodeURIComponent(code)}`)
      .then(async (r) => {
        if (cancelled) return;
        if (r.status === 401) { setState("login"); return; }
        if (r.status === 404) { setState("missing"); return; }
        const d = await r.json().catch(() => null);
        if (!r.ok || !d?.booking) { setState("error"); return; }
        setB(d.booking); setState("ready");
      })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, [code]);

  if (state === "loading")
    return <div className="skeleton mx-auto h-64 max-w-2xl" aria-busy="true" aria-label={t("loadingContract")} />;

  if (state !== "ready" || !b) return (
    <div className="card mx-auto max-w-xl space-y-3 text-center">
      <h1 className="break-words text-2xl font-extrabold">{t("contractTitle", { code })}</h1>
      {state === "login" && <>
        <p className="text-muted">{t("contractLoginBody")}</p>
        <Link className="btn" href="/login">{t("login")}</Link></>}
      {state === "missing" && <>
        <p className="text-muted">{t("contractMissingBody")}</p>
        <Link className="btn" href="/dashboard">{t("goBookings")}</Link></>}
      {state === "error" && <>
        <p className="alert-error">{t("contractLoadFailed")}</p>
        <Link className="btn-ghost" href="/dashboard">{t("goBookings")}</Link></>}
    </div>);

  const contactUnlocked = Boolean(b.contactPhone || b.whatsapp);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="card space-y-4" id="contract">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <Logo />
          <div className="text-end">
            <p className="text-xs text-muted">{t("digitalContract")}</p>
            <strong className="ltr text-lg">{b.code}</strong>
            <span className={`${STATUS_BADGE[b.status] ?? "badge-neutral"} ms-2`}>
              {statusLabel(lang, b.status)}</span>
          </div>
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">{t("vendor")}</dt><dd className="break-words font-bold">{b.vendorName}</dd></div>
          <div><dt className="text-muted">{t("serviceCity")}</dt>
            <dd className="font-bold">{categoryName(lang, b.category)} · {b.area ? `${b.area}, ` : ""}{cityName(lang, b.city)}</dd></div>
          <div><dt className="text-muted">{t("packageWord")}</dt><dd className="font-bold">{b.packageName}</dd></div>
          <div><dt className="text-muted">{t("eventDate")}</dt><dd className="ltr font-bold">{b.eventDate}</dd></div>
          <div><dt className="text-muted">{t("guests")}</dt><dd className="font-bold">{b.guestCount ?? "—"}</dd></div>
          <div><dt className="text-muted">{t("bookingStatus")}</dt>
            <dd className="font-bold">{statusLabel(lang, b.status)}</dd></div>
        </dl>
        <div className="rounded-xl bg-brand-50 p-4 dark:bg-brand-800">
          {b.discountPkr > 0 && (
            <p className="flex flex-wrap justify-between gap-2">
              <span>{t("dealDiscount")}{b.couponCode ? <> (<span className="ltr">{b.couponCode}</span>)</> : ""}</span>
              <strong className="text-success-fg">−{pkr(b.discountPkr)}</strong></p>)}
          <p className="flex flex-wrap justify-between gap-2"><span>{t("packageTotal")}</span><strong>{pkr(b.totalPkr)}</strong></p>
          <p className="flex flex-wrap justify-between gap-2">
            <span>{b.method ? t("tokenVia", { method: b.method }) : t("tokenPlain")}
              {b.paymentReference ? <> · <span className="ltr">{t("refWord", { ref: b.paymentReference })}</span></> : ""}
              {b.paymentStatus ? ` · ${statusLabel(lang, b.paymentStatus)}` : ""}</span>
            <strong>{pkr(b.tokenPkr)}</strong></p>
          <p className="flex flex-wrap justify-between gap-2"><span>{t("balanceBeforeEvent")}</span><strong>{pkr(b.balancePkr)}</strong></p>
        </div>
        <div>
          <h2 className="font-extrabold">{t("vendorContact")}</h2>
          {contactUnlocked
            ? <p className="break-words text-sm">
{t("phone")}: <strong className="ltr">{b.contactPhone ?? "—"}</strong> · {t("whatsapp")}: <strong className="ltr">{b.whatsapp ?? "—"}</strong></p>
: <p className="alert-info mt-1">{t("contactLocked")}</p>}
        </div>
        {b.reminders.length > 0 && (
          <div>
            <h2 className="font-extrabold">{t("remindersScheduled")}</h2>
            <ul className="mt-1 list-inside list-disc text-sm text-muted">
              {b.reminders.map((r) => <li key={`${r.kind}-${r.remindOn}`}>{statusLabel(lang, r.kind)} — <span className="ltr">{r.remindOn}</span></li>)}
            </ul>
          </div>)}
        <p className="border-t border-line pt-3 text-xs text-muted">
{t("contractTerms1")}<Link className="underline" href="/terms">{t("contractTerms2")}</Link>{t("contractTerms3", { date: new Date(b.issuedAt).toLocaleString(lang === "ur" ? "ur-PK" : undefined) })}
        </p>
      </div>
      <div className="no-print flex flex-wrap gap-3">
        <button type="button" className="btn" onClick={() => window.print()}>{t("printPdf")}</button>
        <Link className="btn-ghost" href="/messages">{t("messageVendor")}</Link>
        <Link className="btn-ghost" href="/dashboard">{t("myBookings")}</Link>
      </div>
    </div>);
}
