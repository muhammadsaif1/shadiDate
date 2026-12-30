import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import VendorCard, { VendorEmptyState } from "@/components/VendorCard";
import { CITIES, CATEGORIES, categorySlug, citySlug } from "@/lib/reference";
import { listVendors } from "@/lib/vendors-repo";
export const dynamic = "force-dynamic";
export function generateStaticParams() { return CITIES.map((c) => ({ city: citySlug(c) })); }
export async function generateMetadata({ params }: { params: Promise<{ city: string }> }): Promise<Metadata> {
  const { city } = await params;
  const name = CITIES.find((c) => citySlug(c) === city);
  return { title: `Wedding vendors in ${name ?? city}`,
    description: `Halls, photographers, makeup artists, decorators and caterers in ${name ?? city} with real date availability and token booking.` };
}
export default async function CityPage({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params;
  const name = CITIES.find((c) => citySlug(c) === city);
  if (!name) notFound();
  const { vendors } = await listVendors();
  const list = vendors.filter((v) => v.city === name);
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-extrabold">Wedding vendors in {name}</h1>
        <p className="mt-1 text-muted">Pick your date and see only vendors free that day in {name}.</p></div>
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <Link key={c} href={`/cities/${city}/${categorySlug(c)}`}
            className="chip min-h-[44px] px-4 text-sm">{c} in {name}</Link>))}
      </div>
      {list.length
        ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((v) => <VendorCard key={v.id} vendor={v} />)}</div>
        : <VendorEmptyState city={name} />}
    </div>);
}
