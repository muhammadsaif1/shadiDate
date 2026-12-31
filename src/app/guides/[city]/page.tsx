import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CITY_GUIDES, guideBySlug } from "@/lib/guides";
import { listVendors } from "@/lib/vendors-repo";
import { filterVendors } from "@/lib/search";
import VendorCard from "@/components/VendorCard";
import { cookies } from "next/headers";
import { LANG_COOKIE, cityName, isLang, t as tr } from "@/lib/i18n";

export function generateStaticParams() {
  return CITY_GUIDES.map((g) => ({ city: g.slug }));
}
export async function generateMetadata({ params }: { params: Promise<{ city: string }> }): Promise<Metadata> {
  const g = guideBySlug((await params).city);
  if (!g) return { title: "Guide not found" };
  return {
    title: `Wedding guide: ${g.city} halls, photographers, makeup & budgets`,
    description: g.intro.slice(0, 155),
  };
}
export default async function CityGuidePage({ params }: { params: Promise<{ city: string }> }) {
  const g = guideBySlug((await params).city);
  if (!g) notFound();
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";

  const { vendors } = await listVendors();
  const { items } = filterVendors(vendors, { city: g.city, pageSize: 6 });
  return (
    <article className="space-y-6">
      <div>
        <p className="text-sm font-bold text-brand-700 dark:text-brand-100">{tr(lang, "cityGuideKicker")}</p>
        <h1 className="mt-1 text-3xl font-extrabold">{tr(lang, "planningWeddingIn", { city: cityName(lang, g.city) })}</h1>
        <p className="mt-3 max-w-3xl leading-relaxed text-muted">{g.intro}</p>
      </div>
      <section className="card" aria-label={tr(lang, "popularAreas")}>
        <h2 className="text-xl font-extrabold">{tr(lang, "whereVendors")}</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {g.areas.map((a) => <span key={a} className="chip">{a}</span>)}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card" aria-label={tr(lang, "budgetSection")}>
          <h2 className="text-xl font-extrabold">{tr(lang, "realisticBudget")}</h2>
          <p className="mt-2 leading-relaxed text-muted">{g.budgetNote}</p>
          <Link href="/plan" className="btn-ghost mt-3">{tr(lang, "tryAiPlanner")}</Link>
        </section>
        <section className="card" aria-label={tr(lang, "seasonSection")}>
          <h2 className="text-xl font-extrabold">{tr(lang, "seasonDates")}</h2>
          <p className="mt-2 leading-relaxed text-muted">{g.seasonNote}</p>
          <Link href={`/vendors?city=${g.city}`} className="btn-ghost mt-3">
{tr(lang, "checkFreeVendors")}</Link>
        </section>
      </div>
      <section className="card" aria-label={tr(lang, "localTips")}>
        <h2 className="text-xl font-extrabold">{tr(lang, "localTips")}</h2>
        <ul className="mt-2 list-inside list-disc space-y-1.5 text-muted">
          {g.tips.map((tip) => <li key={tip}>{tip}</li>)}
        </ul>
      </section>
      {items.length > 0 && (
        <section aria-label={tr(lang, "vendorsIn", { city: cityName(lang, g.city) })}>
          <h2 className="mb-3 text-2xl font-extrabold">{tr(lang, "vendorsIn", { city: cityName(lang, g.city) })}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((v) => <VendorCard key={v.slug} vendor={v} />)}
          </div>
        </section>)}
    </article>);
}
