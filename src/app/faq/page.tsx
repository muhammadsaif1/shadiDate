import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = {
  title: "FAQ — token booking, NIC verification, refunds",
  description: "How ShadiDate Sindh works: date-first availability, 20% token, digital contract, NIC verification, platform deals and refund policy.",
};
const FAQS: [string, string][] = [
  ["How is this different from a normal wedding directory?",
   "You pick your wedding date first and only see vendors who are actually free that day. Every vendor keeps a live availability calendar, and a token-paid booking locks the date in the system so it cannot be double-booked."],
  ["How much token do I pay, and to whom?",
   "20% of the payable package price (after any platform-deal coupon). You pay via Easypaisa, JazzCash or bank transfer and submit the transaction reference; our admin verifies it before your date locks and the vendor's contact unlocks. Never pay a vendor directly for a ShadiDate booking — direct payment has no contract protection."],
  ["Why is NIC verification required?",
   "Both families and vendors are NIC-verified before transacting. It stops fake bookings, fake listings and date-blocking fraud. Your NIC image is stored privately, AI extracts the details for you to confirm, and the image is deleted after verification plus a short retention window."],
  ["What is a platform deal / coupon?",
   "A discount that exists only inside a ShadiDate token booking — for example a percentage off with a maximum cap. Booking the same vendor directly outside the platform does not get the deal, and has no digital contract."],
  ["What do I receive after paying the token?",
   "A digital contract/receipt with booking ID, package, date, token paid, balance due, cancellation terms and reminder schedule. The vendor's phone/WhatsApp unlocks at that point, and reminders follow before the event."],
  ["What is the cancellation and refund policy?",
   "If the vendor or platform cancels, your token is refunded 100%. If you cancel: 90% refund at 30+ days before the event, 50% at 15–29 days, 25% at 7–14 days, and no token refund inside 7 days. Unpaid date holds expire automatically after 48 hours."],
  ["Which cities do you cover?",
   "Hyderabad first, then Sukkur, Larkana, Nawabshah and Mirpurkhas — the cities big marketplaces ignore. Vendor listings show their city and area clearly."],
  ["I am a vendor. What does it cost?",
   "Listing is free. We earn commission only on bookings that come through the platform (venues lower, services higher — exact rate agreed at onboarding), plus optional Featured plans for top placement. See the vendor page for details."],
  ["Can I browse without an account?",
   "Yes. Search, compare packages and check dates freely. An account plus NIC verification is required only when you book or list a business."],
];
export default async function FaqPage() {
  const { headers } = await import("next/headers");
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const jsonLd = {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: FAQS.map(([q, a]) => ({
      "@type": "Question", name: q,
      acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <script type="application/ld+json" nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div>
        <h1 className="text-3xl font-extrabold">Frequently asked questions</h1>
        <p className="mt-1 text-muted">Token, contract, NIC, deals and refunds — in plain words.</p>
      </div>
      <div className="space-y-3">
        {FAQS.map(([q, a]) => (
          <details key={q} className="card group">
            <summary className="cursor-pointer font-bold">{q}</summary>
            <p className="mt-2 leading-relaxed text-muted">{a}</p>
          </details>))}
      </div>
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold">Still deciding? Check who is free on your date first.</p>
        <Link href="/vendors" className="btn">Find vendors</Link>
      </div>
    </div>);
}
