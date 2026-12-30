import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CITY_GUIDES, guideBySlug } from "@/lib/guides";
import { listVendors } from "@/lib/vendors-repo";
import { filterVendors } from "@/lib/search";
import VendorCard from "@/components/VendorCard";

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
  const { vendors } = await listVendors();
  const { items } = filterVendors(vendors, { city: g.city, pageSize: 6 });
  return (
    <article className="space-y-6">
      <div>
        <p className="text-sm font-bold text-brand-700 dark:text-brand-100">City wedding guide</p>
        <h1 className="mt-1 text-3xl font-extrabold">Planning a wedding in {g.city}</h1>
        <p className="mt-3 max-w-3xl leading-relaxed text-muted">{g.intro}</p>
      </div>
      <section className="card" aria-label="Popular areas">
        <h2 className="text-xl font-extrabold">Where vendors are</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {g.areas.map((a) => <span key={a} className="chip">{a}</span>)}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card" aria-label="Budget">
          <h2 className="text-xl font-extrabold">Realistic budget</h2>
          <p className="mt-2 leading-relaxed text-muted">{g.budgetNote}</p>
          <Link href="/plan" className="btn-ghost mt-3">Try the AI budget planner</Link>
        </section>
        <section className="card" aria-label="Season">
          <h2 className="text-xl font-extrabold">Season &amp; dates</h2>
          <p className="mt-2 leading-relaxed text-muted">{g.seasonNote}</p>
          <Link href={`/vendors?city=${g.city}`} className="btn-ghost mt-3">
            Check vendors free on your date</Link>
        </section>
      </div>
      <section className="card" aria-label="Local tips">
        <h2 className="text-xl font-extrabold">Local booking tips</h2>
        <ul className="mt-2 list-inside list-disc space-y-1.5 text-muted">
          {g.tips.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </section>
      {items.length > 0 && (
        <section aria-label={`Vendors in ${g.city}`}>
          <h2 className="mb-3 text-2xl font-extrabold">Vendors in {g.city}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((v) => <VendorCard key={v.slug} vendor={v} />)}
          </div>
        </section>)}
    </article>);
}
