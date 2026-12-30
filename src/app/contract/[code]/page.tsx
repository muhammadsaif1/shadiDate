"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import Logo from "@/components/Logo";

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
    return <div className="skeleton mx-auto h-64 max-w-2xl" aria-busy="true" aria-label="Loading contract" />;

  if (state !== "ready" || !b) return (
    <div className="card mx-auto max-w-xl space-y-3 text-center">
      <h1 className="break-words text-2xl font-extrabold">Contract {code}</h1>
      {state === "login" && <>
        <p className="text-muted">Please login with the account you booked from to see this contract.</p>
        <Link className="btn" href="/login">Login</Link></>}
      {state === "missing" && <>
        <p className="text-muted">We could not find a booking with this code on your account.
          Check the code, or open your bookings from the dashboard.</p>
        <Link className="btn" href="/dashboard">Go to my bookings</Link></>}
      {state === "error" && <>
        <p className="alert-error">This contract could not be loaded right now. Please try again shortly.</p>
        <Link className="btn-ghost" href="/dashboard">Go to my bookings</Link></>}
    </div>);

  const contactUnlocked = Boolean(b.contactPhone || b.whatsapp);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="card space-y-4" id="contract">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <Logo />
          <div className="text-end">
            <p className="text-xs text-muted">Digital contract / receipt</p>
            <strong className="text-lg">{b.code}</strong>
            <span className={`${STATUS_BADGE[b.status] ?? "badge-neutral"} ms-2`}>
              {b.status.replaceAll("_", " ")}</span>
          </div>
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Vendor</dt><dd className="break-words font-bold">{b.vendorName}</dd></div>
          <div><dt className="text-muted">Service / city</dt>
            <dd className="font-bold">{b.category} · {b.area ? `${b.area}, ` : ""}{b.city}</dd></div>
          <div><dt className="text-muted">Package</dt><dd className="font-bold">{b.packageName}</dd></div>
          <div><dt className="text-muted">Event date</dt><dd className="font-bold">{b.eventDate}</dd></div>
          <div><dt className="text-muted">Guests</dt><dd className="font-bold">{b.guestCount ?? "—"}</dd></div>
          <div><dt className="text-muted">Booking status</dt>
            <dd className="font-bold">{b.status.replaceAll("_", " ")}</dd></div>
        </dl>
        <div className="rounded-xl bg-brand-50 p-4 dark:bg-brand-800">
          {b.discountPkr > 0 && (
            <p className="flex flex-wrap justify-between gap-2">
              <span>Deal discount{b.couponCode ? ` (${b.couponCode})` : ""}</span>
              <strong className="text-success-fg">−{pkr(b.discountPkr)}</strong></p>)}
          <p className="flex flex-wrap justify-between gap-2"><span>Package total</span><strong>{pkr(b.totalPkr)}</strong></p>
          <p className="flex flex-wrap justify-between gap-2">
            <span>Token (20%){b.method ? ` via ${b.method}` : ""}
              {b.paymentReference ? ` · ref ${b.paymentReference}` : ""}
              {b.paymentStatus ? ` · ${b.paymentStatus}` : ""}</span>
            <strong>{pkr(b.tokenPkr)}</strong></p>
          <p className="flex flex-wrap justify-between gap-2"><span>Balance before event</span><strong>{pkr(b.balancePkr)}</strong></p>
        </div>
        <div>
          <h2 className="font-extrabold">Vendor contact</h2>
          {contactUnlocked
            ? <p className="break-words text-sm">
                Phone: <strong>{b.contactPhone ?? "—"}</strong> · WhatsApp: <strong>{b.whatsapp ?? "—"}</strong></p>
            : <p className="alert-info mt-1">Contact unlocks here once your token payment is verified.
                Until then, please message the vendor inside ShadiDate so your booking stays protected.</p>}
        </div>
        {b.reminders.length > 0 && (
          <div>
            <h2 className="font-extrabold">Reminders scheduled</h2>
            <ul className="mt-1 list-inside list-disc text-sm text-muted">
              {b.reminders.map((r) => <li key={`${r.kind}-${r.remindOn}`}>{r.kind.replaceAll("_", " ")} — {r.remindOn}</li>)}
            </ul>
          </div>)}
        <p className="border-t border-line pt-3 text-xs text-muted">
          Terms: the token locks the vendor for your date once verified. The balance is due
          before the event. Cancellation and refunds follow the policy shown at booking and in
          our <Link className="underline" href="/terms">terms</Link>. This contract was issued{" "}
          {new Date(b.issuedAt).toLocaleString()}. Keep your booking code safe.
        </p>
      </div>
      <div className="no-print flex flex-wrap gap-3">
        <button type="button" className="btn" onClick={() => window.print()}>Print / save PDF</button>
        <Link className="btn-ghost" href="/messages">Message vendor</Link>
        <Link className="btn-ghost" href="/dashboard">My bookings</Link>
      </div>
    </div>);
}
