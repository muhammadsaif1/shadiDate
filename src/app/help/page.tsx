import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Help centre",
  description: "How to book a wedding vendor on ShadiDate: date search, NIC verification, token payment, contract, messages and disputes." };

const TOPICS: { title: string; body: string; href: string; cta: string }[] = [
  { title: "1. Find a vendor free on your date",
    body: "Start with your city and wedding date. We show only vendors who are free that day, with packages and starting prices. Tap the heart on a vendor to shortlist them, then compare your shortlist side by side.",
    href: "/vendors", cta: "Browse vendors" },
  { title: "2. Verify your NIC",
    body: "Booking needs a one-time NIC verification so vendors know you are a real customer. Your NIC images stay in private storage and are never shown to vendors — they only see that you are verified.",
    href: "/verify-nic", cta: "Verify NIC" },
  { title: "3. Pay the token and get your contract",
    body: "Choose a package and pay the 20% token using the payment method shown, then enter your transaction reference. Once the token is verified, your date is locked, you get a digital contract, and the vendor's contact unlocks on the contract page. The balance is due before the event.",
    href: "/dashboard", cta: "My bookings" },
  { title: "4. Message the vendor inside ShadiDate",
    body: "Keep questions, changes and agreements in in-app messages. That record protects you if there is ever a dispute. Photos shared in chat are temporary and deleted automatically, so save anything important yourself.",
    href: "/messages", cta: "Open messages" },
  { title: "5. Plan checklist, budget and guests",
    body: "Your planner keeps your task checklist, spending categories and guest groups saved to your account. The AI budget planner can also split a total budget across categories and match vendors free on your date.",
    href: "/planner", cta: "Open planner" },
  { title: "Something went wrong with a booking?",
    body: "First message the vendor in the app — most issues are fixed quickly. If you cannot agree, open a dispute from your bookings and we will review the contract, payment record and messages.",
    href: "/disputes", cta: "My disputes" },
  { title: "Are you a wedding business?",
    body: "List your hall, studio or service, keep your calendar up to date, and receive token bookings with a digital contract. Vendors are onboarded city by city after NIC and business checks, starting with Hyderabad.",
    href: "/for-vendors", cta: "List your business" },
  { title: "No vendors in your city yet?",
    body: "We only list real, approved businesses, so some cities and categories may still be empty while vendors are being onboarded. Check another city, or check back soon — new vendors appear as soon as they are approved.",
    href: "/vendors", cta: "See all cities" },
];

export default function HelpPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Help centre</h1>
        <p className="mt-1 text-muted">
          Simple answers for booking a wedding vendor on ShadiDate. For anything else,
          contact us through in-app messages after logging in — please never send NIC
          images, bank details or one-time codes by message.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {TOPICS.map((t) => (
          <section key={t.title} className="card flex flex-col">
            <h2 className="text-lg font-extrabold">{t.title}</h2>
            <p className="mt-2 flex-1 text-sm leading-6 text-muted">{t.body}</p>
            <Link className="btn-ghost mt-4 self-start" href={t.href}>{t.cta}</Link>
          </section>))}
      </div>
      <p className="text-sm text-muted">
        More answers in the <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/faq">FAQ</Link>,
        city wedding guides under <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/guides">guides</Link>,
        and the rules in our <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/terms">terms</Link> and{" "}
        <Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/privacy">privacy policy</Link>.
      </p>
    </div>);
}
