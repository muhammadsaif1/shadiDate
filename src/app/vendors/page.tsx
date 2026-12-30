import Link from "next/link";
import type { Metadata } from "next";
import VendorCard, { VendorEmptyState } from "@/components/VendorCard";
import { CITIES, CATEGORIES } from "@/lib/reference";
import { listVendors } from "@/lib/vendors-repo";
import { filterVendors, parseFilters } from "@/lib/search";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Available wedding vendors",
  description: "Search halls, photographers, makeup artists, decorators and caterers by city and wedding date in Sindh." };
export default async function VendorsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const { vendors } = await listVendors();
  const { items, total, pages } = filterVendors(vendors, filters);
  const today = new Date().toISOString().slice(0, 10);
  const pageLink = (p: number) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    q.set("page", String(p)); return `/vendors?${q.toString()}`;
  };
  const hasFilters = Boolean(sp.city || sp.category || sp.date || sp.q || sp.budget || sp.guests);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Available vendors{filters.date ? ` on ${filters.date}` : ""}</h1>
        <p className="mt-1 text-sm text-muted">
          {total} vendor{total === 1 ? "" : "s"} found
          {sp.city ? ` in ${sp.city}` : " across Sindh"} · only real, approved listings are shown</p>
      </div>
      <form className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Vendor filters">
        <label className="text-sm font-semibold">City
          <select name="city" defaultValue={sp.city ?? ""}><option value="">All cities</option>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="text-sm font-semibold">Category
          <select name="category" defaultValue={sp.category ?? ""}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="text-sm font-semibold">Wedding date
          <input type="date" name="date" min={today} defaultValue={sp.date ?? ""} /></label>
        <label className="text-sm font-semibold">Search
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Name or area" maxLength={80} /></label>
        <label className="text-sm font-semibold">Max budget (Rs)
          <input type="number" name="budget" min={0} step={5000} defaultValue={sp.budget ?? ""} /></label>
        <label className="text-sm font-semibold">Min guests (halls)
          <input type="number" name="guests" min={0} step={50} defaultValue={sp.guests ?? ""} /></label>
        <label className="text-sm font-semibold">Sort
          <select name="sort" defaultValue={sp.sort ?? "recommended"}>
            <option value="recommended">Recommended</option><option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option><option value="rating">Top rated</option>
          </select></label>
        <button className="btn self-end">Filter</button>
      </form>
      {items.length === 0
        ? vendors.length === 0
          ? <VendorEmptyState city={sp.city} category={sp.category} />
          : <div className="card text-center">
              <p className="font-bold">No vendors match that date and those filters</p>
              <p className="mt-1 text-sm text-muted">Try another date, a different city, or remove the budget filter.</p>
              {hasFilters && <Link className="btn mt-3" href="/vendors">Clear filters</Link>}
            </div>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((v) => <VendorCard key={v.id} vendor={v} date={filters.date} />)}
          </div>}
      {pages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-3" aria-label="Pagination">
          {(filters.page ?? 1) > 1 && <Link className="btn-ghost" href={pageLink((filters.page ?? 1) - 1)}>← Prev</Link>}
          <span className="text-sm font-semibold">Page {filters.page ?? 1} of {pages}</span>
          {(filters.page ?? 1) < pages && <Link className="btn-ghost" href={pageLink((filters.page ?? 1) + 1)}>Next →</Link>}
        </nav>)}
    </div>);
}
