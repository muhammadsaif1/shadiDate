import Link from "next/link";
import VendorCard, { VendorEmptyState } from "@/components/VendorCard";
import AjrakPattern, { AjrakBand, SindhiTopi } from "@/components/AjrakPattern";
import { CITIES, CATEGORIES, citySlug } from "@/lib/reference";
import { listVendors } from "@/lib/vendors-repo";
import { summariseReviews } from "@/lib/ai/logic";
import { cookies } from "next/headers";
import { LANG_COOKIE, categoryName, cityName, isLang, t as tr } from "@/lib/i18n";
export const dynamic = "force-dynamic";
export default async function Home() {
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";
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
                {tr(lang, "heroCities")}</p>
              <h1 className="mt-4 max-w-2xl text-3xl font-extrabold leading-tight sm:text-5xl">
                {tr(lang, "heroTitle")}</h1>
              <p className="mt-3 max-w-2xl text-white/90">
{tr(lang, "heroBody")}
              </p>
            </div>
            <SindhiTopi className="hidden h-32 w-auto shrink-0 drop-shadow-lg sm:block lg:h-40" />
          </div>
          <form action="/vendors" className="mt-6 grid gap-3 rounded-2xl bg-raised p-4 text-body shadow-soft sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-sm font-semibold">{tr(lang, "city")}
              <select name="city">{CITIES.map((c) => <option key={c} value={c}>{cityName(lang, c)}</option>)}</select></label>
            <label className="text-sm font-semibold">{tr(lang, "category")}
              <select name="category"><option value="">{tr(lang, "allCategories")}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{categoryName(lang, c)}</option>)}</select></label>
            <label className="text-sm font-semibold">{tr(lang, "date")}
              <input type="date" name="date" min={today} required /></label>
            <label className="text-sm font-semibold">{tr(lang, "maxBudget")}
              <input type="number" name="budget" min={0} step={5000} placeholder={tr(lang, "budgetPlaceholder")} /></label>
            <button className="btn self-end">{tr(lang, "search")}</button>
          </form>
          <div className="mt-4 flex flex-wrap gap-3 text-sm font-semibold">
            <Link href="/plan" className="inline-flex min-h-[44px] items-center rounded-full bg-white/15 px-4 py-2 ring-1 ring-white/25 hover:bg-white/25">{tr(lang, "aiPlannerLink")}</Link>
            <Link href="/compare" className="inline-flex min-h-[44px] items-center rounded-full bg-white/15 px-4 py-2 ring-1 ring-white/25 hover:bg-white/25">{tr(lang, "compareShortlisted")}</Link>
            <Link href="/for-vendors" className="inline-flex min-h-[44px] items-center rounded-full bg-white/15 px-4 py-2 ring-1 ring-white/25 hover:bg-white/25">{tr(lang, "listBusiness")}</Link>
          </div>
        </div>
        <AjrakBand className="relative block h-3.5 w-full" id="ajrak-hero-band" />
      </section>

      <section aria-label={tr(lang, "how")}>
        <h2 className="mb-1 text-2xl font-extrabold">{tr(lang, "howTitle")}</h2>
        <p className="mb-4 text-muted">{tr(lang, "howSub")}</p>
        <div className="grid gap-4 md:grid-cols-3">
          {[[tr(lang, "step1Title"), tr(lang, "step1Body")],
            [tr(lang, "step2Title"), tr(lang, "step2Body")],
            [tr(lang, "step3Title"), tr(lang, "step3Body")]].map(([t, d]) => (
            <div key={t} className="card"><strong className="text-lg">{t}</strong><p className="mt-1 text-sm text-muted">{d}</p></div>))}
        </div>
      </section>

      <section aria-label={tr(lang, "categoriesTitle")}>
        <h2 className="mb-4 text-2xl font-extrabold">{tr(lang, "categoriesTitle")}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {CATEGORIES.map((c) => (
            <Link key={c} href={`/vendors?category=${encodeURIComponent(c)}`}
              className="card flex min-h-[44px] items-center justify-center text-center font-bold transition hover:-translate-y-0.5 hover:ring-brand-500">{categoryName(lang, c)}</Link>))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {CITIES.map((c) => (
            <Link key={c} href={`/cities/${citySlug(c)}`}
              className="chip min-h-[44px] px-4 text-sm">{cityName(lang, c)}</Link>))}
        </div>
      </section>

      <section aria-label={tr(lang, "featured")}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-extrabold">{tr(lang, "readyToBook")}</h2>
          <Link className="inline-flex min-h-[44px] items-center font-semibold text-brand-700 dark:text-brand-100" href="/vendors">{tr(lang, "viewAllArrow")}</Link>
        </div>
        {featured.length
          ? <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {featured.map((v) => <VendorCard key={v.id} vendor={v} />)}
              </div>
              {featured[0].reviewList.length > 0 && (
                <p className="card mt-4 text-sm"><strong>{tr(lang, "aiReviewSummary")}</strong> {summariseReviews(featured[0].reviewList)}</p>)}
            </>
          : <VendorEmptyState city="Hyderabad" />}
      </section>

      <section aria-label={tr(lang, "listBusiness")} className="card flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold">{tr(lang, "vendorCtaTitle")}</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
{tr(lang, "vendorCtaBody")}
          </p>
        </div>
        <Link className="btn shrink-0" href="/for-vendors">{tr(lang, "listBusiness")}</Link>
      </section>
    </div>);
}
