"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Vendor } from "@/lib/types";
import { pkr } from "@/lib/format";
import AvailabilityCalendar from "@/components/AvailabilityCalendar";
import PaymentPanel from "../payment-panel";
import { useLang } from "@/components/LanguageProvider";
import { payT } from "@/lib/i18n-payments";
export default function BookingForm({ vendor, live, initialDate, isOwnVendor = false }:
  { vendor: Vendor; live: boolean; initialDate?: string; isOwnVendor?: boolean }) {
  const { lang } = useLang();
  const packages = useMemo(() => vendor.packages.length ? vendor.packages
    : [{ id: "start", name: "Starting package", description: "", pricePkr: vendor.startingPricePkr }],
    [vendor.packages, vendor.startingPricePkr]);
  const [date, setDate] = useState(initialDate ?? "");
  const [packageId, setPackageId] = useState(packages[0].id);
  const [guests, setGuests] = useState("");
  const [name, setName] = useState("");
  const [coupon, setCoupon] = useState("");
  const [discount, setDiscount] = useState(0);
  const [couponMsg, setCouponMsg] = useState("");
  const [msg, setMsg] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(null);
  const [bookedCode, setBookedCode] = useState("");
  const [bookedId, setBookedId] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const pkg = useMemo(() => packages.find((p) => p.id === packageId) ?? packages[0], [packages, packageId]);
  const payable = Math.max(0, pkg.pricePkr - discount);
  const token = Math.round(payable * 0.2);
  async function applyCoupon() {
    if (!coupon.trim()) return;
    const res = await fetch("/api/coupons/validate", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: coupon, vendorSlug: vendor.slug, packageId }) });
    const d = await res.json().catch(() => ({}));
    if (d.ok) { setDiscount(d.discountPkr); setCouponMsg(`Deal applied: −${pkr(d.discountPkr)}`); }
    else { setDiscount(0); setCouponMsg(d.reason ?? d.error ?? "Coupon not valid"); }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!date) { setMsg({ kind: "error", text: "Select your wedding date first." }); return; }
    setBusy(true); setMsg(null); setNeedsLogin(false);
    try {
      const res = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendorSlug: vendor.slug, packageId, eventDate: date,
          guestCount: guests ? Number(guests) : undefined, method: "bank",
          paymentReference: "", customerName: name || undefined,
          couponCode: discount > 0 ? coupon.trim() : undefined }) });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) setNeedsLogin(true);
      if (!res.ok) throw new Error(data.error ?? "Booking failed");
      setBookedCode(data.booking.code);
      setBookedId(data.booking.id ?? "");
      setMsg({ kind: "success",
        text: `${data.booking.note} Booking code: ${data.booking.code}. ${data.booking.instructions}` });
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof Error ? err.message : "Booking failed" });
    }
    finally { setBusy(false); }
  }
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <h1 className="break-words text-3xl font-extrabold">Book {vendor.businessName}</h1>
        {!live && <p className="alert-warning">Bookings are not open yet for this vendor — please check back soon.</p>}
        {isOwnVendor && <p role="alert" className="alert-warning">{payT(lang, "selfBooking")}</p>}
        <AvailabilityCalendar blockedDates={vendor.blockedDates} bookedDates={vendor.bookedDates}
          selected={date || undefined} onSelect={setDate} />
      </div>
      <form onSubmit={submit} className="card h-fit space-y-3">
        <label className="block text-sm font-semibold">Package
          <select value={packageId} onChange={(e) => { setPackageId(e.target.value); setDiscount(0); setCouponMsg(""); }}>
            {packages.map((p) => <option key={p.id} value={p.id}>{p.name} — {pkr(p.pricePkr)}</option>)}
          </select></label>
        <div className="rounded-xl bg-brand-50 p-4 dark:bg-brand-800">
          <p>Event date: <strong>{date || "Select a green date"}</strong></p>
          <p>Package total: <strong>{pkr(pkg.pricePkr)}</strong></p>
          {discount > 0 && <p>Deal discount: <strong className="text-success-fg">−{pkr(discount)}</strong></p>}
          <p>Token now (20%): <strong className="text-brand-700 dark:text-brand-100">{pkr(token)}</strong></p>
          <p>Balance before event: <strong>{pkr(payable - token)}</strong></p>
        </div>
        <div>
          <label className="block text-sm font-semibold" htmlFor="coupon">Deal code (only if you have one)
            <span className="mt-1 flex gap-2">
              <input id="coupon" value={coupon} maxLength={40} placeholder="Enter code"
                onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setDiscount(0); setCouponMsg(""); }} />
              <button type="button" className="btn-ghost shrink-0" onClick={applyCoupon}>Apply</button>
            </span></label>
          {couponMsg && <p role="status" className="mt-1 text-sm font-semibold">{couponMsg}</p>}
        </div>
        <label className="block text-sm font-semibold">Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Full name" /></label>
        <label className="block text-sm font-semibold">Guests (optional)
          <input type="number" min={1} max={10000} value={guests} onChange={(e) => setGuests(e.target.value)} /></label>
        <p className="rounded-xl bg-brand-50 p-3 text-sm text-muted dark:bg-brand-800 dark:text-brand-100">
          {payT(lang, "bookingPaymentNote")}
        </p>
        <button className="btn w-full" disabled={busy || !live || isOwnVendor}>{busy ? "Booking…" : `Book with ${pkr(token)} token`}</button>
        {msg && <p role={msg.kind === "error" ? "alert" : "status"} className={`alert-${msg.kind}`}>{msg.text}</p>}
        {needsLogin && <Link href="/login" className="btn w-full">Login to book</Link>}
        {bookedCode && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Link href={`/contract/${bookedCode}`} className="btn">View contract</Link>
            <Link href="/dashboard" className="btn-ghost">My bookings</Link>
          </div>)}
        <p className="text-sm text-muted">
          NIC-verified users only. Your date locks and the vendor&apos;s contact unlocks
          after your token payment is verified.
        </p>
        <Link href="/verify-nic" className="btn-ghost w-full">Verify NIC</Link>
      </form>
      {bookedId && (
        <div className="lg:col-span-2">
          <PaymentPanel bookingId={bookedId} />
        </div>)}
    </div>);
}
