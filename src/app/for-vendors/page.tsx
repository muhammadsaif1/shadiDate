import type { Metadata } from "next";
import Link from "next/link";
import { pkr } from "@/lib/format";
import { VENDOR_PLANS } from "@/lib/phase4-logic.mjs";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang, t as tr, type StringKey } from "@/lib/i18n";
const PLAN_NAME_KEYS: Record<string, StringKey> = {
  free: "planFreeName", featured_monthly: "planFeaturedMonthly",
  featured_season: "planFeaturedSeason",
};
const PERK_KEYS: Record<string, StringKey> = {
  "Public profile + packages": "perkPublicProfile",
  "Availability calendar": "perkCalendar",
  "Token bookings + contract": "perkTokenContract",
  "Featured badge + top of search": "perkFeaturedBadge",
  "20 photos, 8 packages": "perkPhotosPackages",
  "Platform-deal coupon eligibility": "perkCoupon",
  "Featured for a full season": "perkFeaturedSeason",
  "30 photos, 12 packages": "perkPhotosPackages30",
  "Priority support": "perkPrioritySupport",
};
export const metadata: Metadata = {
  title: "List your wedding business — Hyderabad, Sukkur, Larkana, Nawabshah, Mirpurkhas",
  description: "Free listing for halls, photographers, makeup artists, decorators and caterers. Live availability calendar, token-paid bookings, commission only on platform bookings.",
};
export default async function ForVendorsPage() {
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";

  return (
    <div className="space-y-8">
      <section className="card text-center">
        <p className="text-sm font-bold text-brand-700 dark:text-brand-100">{tr(lang, "fvKicker")}</p>
        <h1 className="mx-auto mt-2 max-w-2xl text-3xl font-extrabold sm:text-4xl">
{tr(lang, "fvTitle")}
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-muted">
{tr(lang, "fvSub")}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href="/vendor" className="btn">{tr(lang, "createListing")}</Link>
          <Link href="/verify-nic" className="btn-ghost">{tr(lang, "verifyNicFirst")}</Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3" aria-label={tr(lang, "fvHowAria")}>
        {[
          [tr(lang, "fvStep1t"), tr(lang, "fvStep1b")],
          [tr(lang, "fvStep2t"), tr(lang, "fvStep2b")],
          [tr(lang, "fvStep3t"), tr(lang, "fvStep3b")],
        ].map(([title, body]) => (
          <div key={title} className="card"><strong>{title}</strong>
            <p className="mt-1 text-sm text-muted">{body}</p></div>))}
      </section>

      <section className="card" aria-label={tr(lang, "commissionAria")}>
        <h2 className="text-2xl font-extrabold">{tr(lang, "commissionTitle")}</h2>
        <div className="mt-3 grid gap-4 text-sm leading-relaxed text-muted md:grid-cols-2">
          <p><strong className="text-current">{tr(lang, "commission1a")}</strong>{tr(lang, "commission1b")}</p>
          <p><strong className="text-current">{tr(lang, "commission2a")}</strong>{tr(lang, "commission2b")}</p>
        </div>
      </section>

      <section aria-label={tr(lang, "vendorPlansAria")}>
        <h2 className="mb-3 text-2xl font-extrabold">{tr(lang, "plans")}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {VENDOR_PLANS.map((p) => (
            <div key={p.code} className={`card ${p.featured ? "ring-2 ring-gold-500" : ""}`}>
              <strong className="text-lg">{PLAN_NAME_KEYS[p.code] ? tr(lang, PLAN_NAME_KEYS[p.code]) : p.name}</strong>
              <p className="mt-1 text-2xl font-extrabold">
                {p.pricePkr ? pkr(p.pricePkr) : tr(lang, "free")}
                {p.periodDays ? <span className="text-sm font-semibold text-muted"> {tr(lang, "perDays", { days: p.periodDays })}</span> : null}
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-muted">
                {p.perks.map((perk) => <li key={perk}>{PERK_KEYS[perk] ? tr(lang, PERK_KEYS[perk]) : perk}</li>)}
              </ul>
            </div>))}
        </div>
        <p className="mt-3 text-sm text-muted">
{tr(lang, "foundingNote")}<Link className="font-bold text-brand-700 dark:text-brand-100" href="/vendor">{tr(lang, "startListing")}</Link>
        </p>
      </section>
    </div>);
}
