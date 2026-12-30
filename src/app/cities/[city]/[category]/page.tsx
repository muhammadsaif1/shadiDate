import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import VendorCard, { VendorEmptyState } from "@/components/VendorCard";
import { CITIES, CATEGORIES, categorySlug, citySlug } from "@/lib/reference";
import { listVendors } from "@/lib/vendors-repo";
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ city: string; category: string }> }): Promise<Metadata> {
  const { city, category } = await params;
  const cityName = CITIES.find((c) => citySlug(c) === city) ?? city;
  const catName = CATEGORIES.find((c) => categorySlug(c) === category) ?? category;
  return { title: `${catName} in ${cityName}`,
    description: `${catName} in ${cityName} with packages, prices, reviews and real date availability. Book with 20% token.` };
}
export default async function CityCategoryPage({ params }: { params: Promise<{ city: string; category: string }> }) {
  const { city, category } = await params;
  const cityName = CITIES.find((c) => citySlug(c) === city);
  const catName = CATEGORIES.find((c) => categorySlug(c) === category);
  if (!cityName || !catName) notFound();
  const { vendors } = await listVendors();
  const list = vendors.filter((v) => v.city === cityName && v.category === catName);
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-extrabold">{catName} in {cityName}</h1>
        <p className="mt-1 text-muted">Compare packages and check your wedding date before paying any token.</p></div>
      {list.length
        ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((v) => <VendorCard key={v.id} vendor={v} />)}</div>
        : <>
            <VendorEmptyState city={cityName} category={catName} />
            <p className="text-center text-sm">
              <Link className="inline-flex min-h-[44px] items-center font-bold text-brand-700 dark:text-brand-100"
                href={`/vendors?category=${encodeURIComponent(catName)}`}>See {catName} in all cities →</Link>
            </p>
          </>}
    </div>);
}
