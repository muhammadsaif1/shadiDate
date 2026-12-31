"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import { refundQuote } from "@/lib/phase3-logic.mjs";
import { useToast } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";
import DisputeModal from "@/components/DisputeModal";
import type { MyBooking } from "@/lib/db-types";
import { useLang } from "@/components/LanguageProvider";
import { mapApiError, statusLabel } from "@/lib/i18n";

export default function Dashboard() {
  const { t, lang } = useLang();
  const { toast } = useToast();
  const [bookings, setBookings] = useState<MyBooking[] | null>(null);
  const [error, setError] = useState("");
  const [cancelTarget, setCancelTarget] = useState<MyBooking | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<MyBooking | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/bookings");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ? mapApiError(lang, d.error) : t("loadBookingsFailed")); return; }
      setError(""); setBookings(d.bookings ?? []);
    } catch { setError(t("loadBookingsConn")); }
  }, [lang, t]);
  useEffect(() => { load(); }, [load]);

  async function cancelBooking() {
    if (!cancelTarget || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/bookings/lifecycle", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: cancelTarget.id, action: "cancel" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.error ? mapApiError(lang, d.error) : t("cancellationFailed"), "error"); return; }
      toast(t("cancelledRefund", { amount: pkr(d.refund?.refundPkr ?? 0) }), "success");
      setCancelTarget(null); load();
    } catch { toast(t("cancellationFailedConn"), "error"); }
    finally { setBusy(false); }
  }
  const quote = cancelTarget ? refundQuote({
    status: cancelTarget.status, eventDate: cancelTarget.event_date,
    tokenPkr: cancelTarget.token_pkr, cancelledBy: "customer",
  }) : null;

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">{t("myDashboard")}</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/verify-nic" className="card"><strong>{t("nicVerification")}</strong><p className="text-sm text-muted">{t("requiredBeforeBooking")}</p></Link>
        <Link href="/vendors" className="card"><strong>{t("findVendors")}</strong><p className="text-sm text-muted">{t("searchCityDate")}</p></Link>
        <Link href="/messages" className="card"><strong>{t("messages")}</strong><p className="text-sm text-muted">{t("chatWithVendors")}</p></Link>
        <Link href="/disputes" className="card"><strong>{t("myDisputes")}</strong><p className="text-sm text-muted">{t("disputesCardSub")}</p></Link>
        <Link href="/planner" className="card"><strong>{t("weddingPlanner")}</strong><p className="text-sm text-muted">{t("plannerCardSub")}</p></Link>
        <Link href="/notifications" className="card"><strong>{t("notifications")}</strong><p className="text-sm text-muted">{t("notifCardSub")}</p></Link>
        <Link href="/vendor" className="card"><strong>{t("vendorDesk")}</strong><p className="text-sm text-muted">{t("vendorDeskSub")}</p></Link>
      </div>
      {error && <p role="alert" className="alert-error rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      <section className="card" aria-label={t("myBookings")}>
        <h2 className="mb-3 text-xl font-extrabold">{t("myBookingsContracts")}</h2>
        {bookings === null && !error && (
          <div className="space-y-2" aria-label={t("loadingBookings")}>
            {[1, 2].map((i) => <div key={i} className="skeleton h-16" />)}
          </div>)}
        {bookings !== null && bookings.length > 0 && (
          <div className="space-y-2">{bookings.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
              <span><strong className="ltr">{b.booking_code}</strong> · {b.vendors?.business_name ?? t("vendorFallback")} · <span className="ltr">{b.event_date}</span></span>
              <span>{pkr(b.total_pkr)} · {t("tokenWord")} {pkr(b.token_pkr)} · <strong>{statusLabel(lang, b.status)}</strong>
                {b.dispute_status === "open" && <span className="chip ms-2">{t("disputeOpen")}</span>}</span>
              <span className="flex flex-wrap gap-2">
                <Link className="btn-ghost px-3 py-1.5" href={`/contract/${b.booking_code}`}>{t("contract")}</Link>
                {b.dispute_status === "open"
                  ? <Link className="btn-ghost px-3 py-1.5" href="/disputes">{t("viewDispute")}</Link>
                  : ["token_paid", "confirmed", "completed", "cancelled", "refunded"].includes(b.status)
                    ? <button type="button" className="btn-ghost px-3 py-1.5"
                        onClick={() => setDisputeTarget(b)}>{t("dispute")}</button>
                    : null}
                {!["completed", "cancelled", "refunded"].includes(b.status) &&
                  <button type="button" className="btn-ghost px-3 py-1.5"
                    onClick={() => setCancelTarget(b)}>{t("cancel")}</button>}
              </span>
            </div>))}</div>)}
        {bookings !== null && bookings.length === 0 && (
          <p className="text-sm text-muted">{t("noBookings")}
            <Link className="font-bold text-brand-700" href="/vendors">
{t("findVendorDate")}</Link></p>)}
      </section>
      <ConfirmDialog open={Boolean(cancelTarget)} danger loading={busy}
        title={t("cancelBookingTitle")}
        message={cancelTarget && quote
          ? `${t("cancelMessage", { code: cancelTarget.booking_code, vendor: cancelTarget.vendors?.business_name ?? t("theVendor"), date: cancelTarget.event_date })} ${quote.cancellable ? t("refundUnderPolicy", { amount: pkr(quote.refundPkr) }) : mapApiError(lang, quote.reason)} ${t("cannotUndo")}`
          : ""}
        confirmLabel={t("yesCancel")}
        onConfirm={cancelBooking} onClose={() => setCancelTarget(null)} />
      {disputeTarget && (
        <DisputeModal open bookingId={disputeTarget.id}
          bookingCode={disputeTarget.booking_code}
          vendorName={disputeTarget.vendors?.business_name}
          onClose={() => setDisputeTarget(null)}
          onSubmitted={() => load()} />)}
    </div>);
}
