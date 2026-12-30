import type { Metadata } from "next";
import Link from "next/link";
import { pkr } from "@/lib/format";
import { VENDOR_PLANS } from "@/lib/phase4-logic.mjs";
export const metadata: Metadata = {
  title: "List your wedding business — Hyderabad, Sukkur, Larkana, Nawabshah, Mirpurkhas",
  description: "Free listing for halls, photographers, makeup artists, decorators and caterers. Live availability calendar, token-paid bookings, commission only on platform bookings.",
};
export default function ForVendorsPage() {
  return (
    <div className="space-y-8">
      <section className="card text-center">
        <p className="text-sm font-bold text-brand-700 dark:text-brand-100">For halls · photographers · makeup · decor · caterers · mehndi</p>
        <h1 className="mx-auto mt-2 max-w-2xl text-3xl font-extrabold sm:text-4xl">
          Families in your city are searching by wedding date. Be free — and be found.
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-muted">
          Big marketplaces focus on Karachi, Lahore and Islamabad. ShadiDate Sindh is built
          for Hyderabad, Sukkur, Larkana, Nawabshah and Mirpurkhas: your live calendar,
          your packages with clear prices, and token-paid bookings with a digital contract.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href="/vendor" className="btn">Create your listing</Link>
          <Link href="/verify-nic" className="btn-ghost">Verify NIC first</Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3" aria-label="How it works for vendors">
        {[
          ["1. List free, verify once", "NIC verification + business check. Add packages, photos and prices — families compare without calling ten vendors."],
          ["2. Keep your calendar live", "Block booked dates in one tap. Families only enquire for dates you are actually free — no wasted calls for full dates."],
          ["3. Get token-paid bookings", "Family pays 20% token through the platform; you confirm in your desk. Contract, reminders and balance tracking are automatic."],
        ].map(([title, body]) => (
          <div key={title} className="card"><strong>{title}</strong>
            <p className="mt-1 text-sm text-muted">{body}</p></div>))}
      </section>

      <section className="card" aria-label="Commission explained">
        <h2 className="text-2xl font-extrabold">Commission, explained honestly</h2>
        <div className="mt-3 grid gap-4 text-sm leading-relaxed text-muted md:grid-cols-2">
          <p><strong className="text-current">You pay only when we bring you a booking.</strong>{" "}
            Listing is free. Commission applies to the payable amount of bookings made
            through ShadiDate — typically 5% for halls/marquees, 7% caterers, 8% decorators
            and 10% photographers/makeup/mehndi, agreed with you at onboarding and visible
            in your earnings statement on every booking. Walk-in and word-of-mouth bookings
            outside the platform are yours, commission-free.</p>
          <p><strong className="text-current">Why families stay on-platform:</strong> platform-deal
            coupons, a written digital contract, NIC-verified counterparties and reminders.
            That protects your date too — a token-paid family is a serious family, and
            cancellations follow a published refund policy instead of arguments.</p>
        </div>
      </section>

      <section aria-label="Vendor plans">
        <h2 className="mb-3 text-2xl font-extrabold">Plans</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {VENDOR_PLANS.map((p) => (
            <div key={p.code} className={`card ${p.featured ? "ring-2 ring-gold-500" : ""}`}>
              <strong className="text-lg">{p.name}</strong>
              <p className="mt-1 text-2xl font-extrabold">
                {p.pricePkr ? pkr(p.pricePkr) : "Free"}
                {p.periodDays ? <span className="text-sm font-semibold text-muted"> / {p.periodDays} days</span> : null}
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-muted">
                {p.perks.map((perk) => <li key={perk}>{perk}</li>)}
              </ul>
            </div>))}
        </div>
        <p className="mt-3 text-sm text-muted">
          Founding vendors in Hyderabad: featured placement is limited per category and city,
          so early verified listings get seen first. <Link className="font-bold text-brand-700 dark:text-brand-100" href="/vendor">Start your listing →</Link>
        </p>
      </section>
    </div>);
}
