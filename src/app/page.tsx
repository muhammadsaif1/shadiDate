import Link from "next/link";
import VendorCard, { VendorEmptyState } from "@/components/VendorCard";
import AjrakPattern, { AjrakBand, SindhiTopi } from "@/components/AjrakPattern";
import { CITIES, CATEGORIES, citySlug } from "@/lib/reference";
import { listVendors } from "@/lib/vendors-repo";
import { summariseReviews } from "@/lib/ai/logic";
export const dynamic = "force-dynamic";
export default async function Home() {
  const { vendors } = await listVendors();
  const featured = [...vendors]
    .sort((a, b) => Number(Boolean(b.featuredUntil)) - Number(Boolean(a.featuredUntil)) || b.rating - a.rating)
    .slice(0, 4);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-10">
      {/* Hero: original Ajrak-inspired pattern at low opacity behind a deep
          indigo/madder overlay, so white text keeps strong contrast in
          both light and dark themes. Static SVG — reduced-motion safe. */}
      <section className="relative overflow-hidden rounded-3xl text-white shadow-soft">
        <div className="absolute inset-0 bg-gradient-to-br from-ajrak-indigo via-[#3d1a4d] to-ajrak-red" aria-hidden="true" />
        <AjrakPattern className="absolute inset-0 h-full w-full opacity-25" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" aria-hidden="true" />
        <div className="relative px-5 py-10 sm:px-8 sm:py-14">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="chip !bg-white/15 !text-white ring-1 ring-white/30">
                Hyderabad · Sukkur · Larkana · Nawabshah · Mirpurkhas</p>
              <h1 className="mt-4 max-w-2xl text-3xl font-extrabold leading-tight sm:text-5xl">
                Pick your wedding date. See only vendors free that day.</h1>
              <p className="mt-3 max-w-2xl text-white/90">
                Halls, photographers, makeup artists, decorators and caterers in Sindh —
                real date availability, clear packages, and a 20% token booking with a
                digital contract. No endless phone calls.
              </p>
            </div>
            <SindhiTopi className="hidden h-32 w-auto shrink-0 drop-shadow-lg sm:block lg:h-40" />
          </div>
          <form action="/vendors" className="mt-6 grid gap-3 rounded-2xl bg-raised p-4 text-body shadow-soft sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-sm font-semibold">City
              <select name="city">{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="text-sm font-semibold">Category
              <select name="category"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="text-sm font-semibold">Wedding date
              <input type="date" name="date" min={today} required /></label>
            <label className="text-sm font-semibold">Max budget (Rs)
              <input type="number" name="budget" min={0} step={5000} placeholder="e.g. 150000" /></label>
            <button className="btn self-end">Search available</button>
          </form>
          <div className="mt-4 flex flex-wrap gap-3 text-sm font-semibold">
            <Link href="/plan" className="inline-flex min-h-[44px] items-center rounded-full bg-white/15 px-4 py-2 ring-1 ring-white/25 hover:bg-white/25">✨ AI budget planner</Link>
            <Link href="/compare" className="inline-flex min-h-[44px] items-center rounded-full bg-white/15 px-4 py-2 ring-1 ring-white/25 hover:bg-white/25">Compare shortlisted</Link>
            <Link href="/for-vendors" className="inline-flex min-h-[44px] items-center rounded-full bg-white/15 px-4 py-2 ring-1 ring-white/25 hover:bg-white/25">List your business</Link>
          </div>
        </div>
        <AjrakBand className="relative block h-3.5 w-full" id="ajrak-hero-band" />
      </section>

      <section aria-label="How it works">
        <h2 className="mb-1 text-2xl font-extrabold">How ShadiDate works</h2>
        <p className="mb-4 text-muted">Three simple steps — from date to booked vendor.</p>
        <div className="grid gap-4 md:grid-cols-3">
          {[["1. Choose your date", "Pick your city and wedding date first. We show only vendors who are actually free that day."],
            ["2. Compare and shortlist", "See packages, prices and reviews side by side. Shortlist the vendors you like."],
            ["3. Pay token, get contract", "Pay a 20% token to lock your date. You get a digital contract, the vendor's contact, and reminders before the event."]].map(([t, d]) => (
            <div key={t} className="card"><strong className="text-lg">{t}</strong><p className="mt-1 text-sm text-muted">{d}</p></div>))}
        </div>
      </section>

      <section aria-label="Categories">
        <h2 className="mb-4 text-2xl font-extrabold">What do you need for your wedding?</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {CATEGORIES.map((c) => (
            <Link key={c} href={`/vendors?category=${encodeURIComponent(c)}`}
              className="card flex min-h-[44px] items-center justify-center text-center font-bold transition hover:-translate-y-0.5 hover:ring-brand-500">{c}</Link>))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {CITIES.map((c) => (
            <Link key={c} href={`/cities/${citySlug(c)}`}
              className="chip min-h-[44px] px-4 text-sm">{c}</Link>))}
        </div>
      </section>

      <section aria-label="Featured vendors">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-extrabold">Vendors ready to book</h2>
          <Link className="inline-flex min-h-[44px] items-center font-semibold text-brand-700 dark:text-brand-100" href="/vendors">View all →</Link>
        </div>
        {featured.length
          ? <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {featured.map((v) => <VendorCard key={v.id} vendor={v} />)}
              </div>
              {featured[0].reviewList.length > 0 && (
                <p className="card mt-4 text-sm"><strong>AI review summary:</strong> {summariseReviews(featured[0].reviewList)}</p>)}
            </>
          : <VendorEmptyState city="Hyderabad" />}
      </section>

      <section aria-label="For vendors" className="card flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold">Do you run a wedding business in Sindh?</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
            List your hall, studio or service, show your real free dates, and receive
            token bookings with a digital contract. Founding vendors are being onboarded
            in Hyderabad first.
          </p>
        </div>
        <Link className="btn shrink-0" href="/for-vendors">List your business</Link>
      </section>
    </div>);
}
