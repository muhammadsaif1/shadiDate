import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Terms of use",
  description: "ShadiDate booking, token, contract, cancellation and vendor terms in plain language." };

const SECTIONS: [string, string[]][] = [
  ["What ShadiDate is", [
    "ShadiDate helps families in Sindh find wedding vendors who are free on their wedding date, and book them with a token payment and a digital contract. The wedding service itself is provided by the vendor you book, not by ShadiDate.",
    "Only real, approved businesses are listed. If a city or category has no vendors yet, we say so — we do not show sample listings.",
  ]],
  ["Accounts and NIC verification", [
    "You need an account to book, message, use the planner or list a business. Booking and vendor listing also require NIC verification, so both sides know who they are dealing with.",
    "Give correct details and keep your login safe. You are responsible for activity on your account.",
  ]],
  ["Booking and token payment", [
    "Choose a vendor, package and date, then pay the token shown at booking (20% of the package total after any deal discount) using one of the payment methods offered, and submit your transaction reference.",
    "Your date is locked once the token payment is verified. Until verification, the date is held only for the short hold period shown in your booking, and another customer may still book it.",
    "The remaining balance is due before the event, as shown on your digital contract. Keep your booking code safe — it is your receipt reference.",
  ]],
  ["Digital contract", [
    "After booking you receive a digital contract showing the vendor, package, date, total, token and balance. Please check it immediately and tell us through in-app messages if anything is wrong.",
    "The vendor's phone and WhatsApp contact unlock on the contract page after token verification.",
  ]],
  ["Keep bookings inside ShadiDate (anti-bypass)", [
    "Please do not move a ShadiDate booking outside the platform to avoid the token or commission. Bookings taken outside lose the contract record, reminders and dispute support, and accounts that repeatedly bypass bookings may be suspended.",
    "Deal codes, where offered, are valid only on ShadiDate bookings and only under the conditions shown with the code.",
  ]],
  ["Cancellation, refunds and disputes", [
    "Cancellation and refund terms for your booking are shown at booking and on your contract. If plans change, contact the vendor through in-app messages as early as possible and open a dispute from your bookings if you cannot agree.",
    "In a dispute we review the contract, payment record and in-app messages. This is one more reason to keep communication and payments inside ShadiDate.",
    "If a vendor cancels a confirmed booking, we will help you find an alternative where possible and process any refund due under the booking terms.",
  ]],
  ["Vendor responsibilities", [
    "Vendors must keep their calendar, packages and prices accurate, honour confirmed bookings, and provide the service described in the booked package.",
    "Vendor listings are approved after NIC and business checks. We may suspend or remove listings that are inaccurate, unresponsive or repeatedly disputed.",
  ]],
  ["Acceptable use", [
    "Do not post false information, impersonate another person or business, share someone else's NIC or contact details, or use ShadiDate for anything unlawful.",
    "Chat is for booking discussion. Temporary chat photos are deleted automatically after a short period — do not share NIC images, bank details or one-time codes in chat.",
  ]],
  ["Liability", [
    "We work hard to keep listings, calendars and contracts accurate, but vendors provide the actual wedding services. Nothing in these terms limits rights you have under applicable law.",
    "If something goes wrong with a booking, tell us promptly through in-app messages or the help centre so we can review the record and help.",
  ]],
  ["Changes and contact", [
    "We may update these terms as ShadiDate grows; the version on this page is the current one. For questions, contact us through in-app messages or the help centre below.",
  ]],
];

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Terms of use</h1>
        <p className="mt-1 text-muted">The simple rules for booking and listing on ShadiDate.</p>
      </div>
      {SECTIONS.map(([title, paras]) => (
        <section key={title} className="card">
          <h2 className="text-xl font-extrabold">{title}</h2>
          {paras.map((p) => <p key={p.slice(0, 40)} className="mt-2 text-sm leading-6">{p}</p>)}
        </section>))}
      <p className="text-sm text-muted">
        See also our <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/privacy">privacy policy</Link>{" "}
        and <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/help">help centre</Link>.
      </p>
    </div>);
}
