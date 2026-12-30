import type { Metadata } from "next";
import Link from "next/link";
import { CITY_GUIDES } from "@/lib/guides";
export const metadata: Metadata = {
  title: "Wedding guides for Sindh cities",
  description: "Original wedding planning guides for Hyderabad, Sukkur, Larkana, Nawabshah and Mirpurkhas: areas, budgets, seasons and booking tips.",
};
export default function GuidesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Wedding guides — smaller Sindhi cities</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Big marketplaces write for Karachi, Lahore and Islamabad. We write for home:
          real areas, realistic budgets and the mistakes families here actually make.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CITY_GUIDES.map((g) => (
          <Link key={g.slug} href={`/guides/${g.slug}`} className="card block">
            <strong className="text-lg">Weddings in {g.city}</strong>
            <p className="mt-1 line-clamp-3 text-sm text-muted">{g.intro}</p>
            <span className="mt-2 inline-block font-bold text-brand-700 dark:text-brand-100">Read guide →</span>
          </Link>))}
      </div>
    </div>);
}
