import Link from "next/link";
import type { Metadata } from "next";
import VendorCard, { VendorEmptyState } from "@/components/VendorCard";
import { CITIES, CATEGORIES } from "@/lib/reference";
import { listVendors } from "@/lib/vendors-repo";
import { filterVendors, parseFilters } from "@/lib/search";
import { cookies } from "next/headers";
import { LANG_COOKIE, categoryName, cityName, isLang, t as tr } from "@/lib/i18n";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Available wedding vendors",
  description: "Search halls, photographers, makeup artists, decorators and caterers by city and wedding date in Sindh." };
export default async function VendorsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";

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
        <h1 className="text-3xl font-extrabold">{filters.date ? tr(lang, "availableVendorsOn", { date: filters.date }) : tr(lang, "availableVendors")}</h1>
        <p className="mt-1 text-sm text-muted">
          {sp.city
            ? tr(lang, total === 1 ? "vendorFoundIn" : "vendorsFoundIn", { count: total, city: cityName(lang, sp.city) })
            : tr(lang, total === 1 ? "vendorFoundAcross" : "vendorsFoundAcross", { count: total })}</p>
      </div>
      <form className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label={tr(lang, "vendorFilters")}>
        <label className="text-sm font-semibold">{tr(lang, "city")}
          <select name="city" defaultValue={sp.city ?? ""}><option value="">{tr(lang, "allCities")}</option>{CITIES.map((c) => <option key={c} value={c}>{cityName(lang, c)}</option>)}</select></label>
        <label className="text-sm font-semibold">{tr(lang, "category")}
          <select name="category" defaultValue={sp.category ?? ""}><option value="">{tr(lang, "allCategories")}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{categoryName(lang, c)}</option>)}</select></label>
        <label className="text-sm font-semibold">{tr(lang, "date")}
          <input type="date" name="date" min={today} defaultValue={sp.date ?? ""} /></label>
        <label className="text-sm font-semibold">{tr(lang, "searchLabel")}
          <input name="q" defaultValue={sp.q ?? ""} placeholder={tr(lang, "searchPlaceholder")} maxLength={80} /></label>
        <label className="text-sm font-semibold">{tr(lang, "maxBudget")}
          <input type="number" name="budget" min={0} step={5000} defaultValue={sp.budget ?? ""} /></label>
        <label className="text-sm font-semibold">{tr(lang, "minGuests")}
          <input type="number" name="guests" min={0} step={50} defaultValue={sp.guests ?? ""} /></label>
        <label className="text-sm font-semibold">{tr(lang, "sort")}
          <select name="sort" defaultValue={sp.sort ?? "recommended"}>
            <option value="recommended">{tr(lang, "sortRecommended")}</option><option value="price-asc">{tr(lang, "sortPriceAsc")}</option>
            <option value="price-desc">{tr(lang, "sortPriceDesc")}</option><option value="rating">{tr(lang, "sortRating")}</option>
          </select></label>
        <button className="btn self-end">{tr(lang, "filter")}</button>
      </form>
      {items.length === 0
        ? vendors.length === 0
          ? <VendorEmptyState city={sp.city} category={sp.category} />
          : <div className="card text-center">
              <p className="font-bold">{tr(lang, "noMatchTitle")}</p>
              <p className="mt-1 text-sm text-muted">{tr(lang, "noMatchBody")}</p>
              {hasFilters && <Link className="btn mt-3" href="/vendors">{tr(lang, "clearFilters")}</Link>}
            </div>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((v) => <VendorCard key={v.id} vendor={v} date={filters.date} />)}
          </div>}
      {pages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-3" aria-label={tr(lang, "pagination")}>
          {(filters.page ?? 1) > 1 && <Link className="btn-ghost" href={pageLink((filters.page ?? 1) - 1)}>{tr(lang, "prevArrow")}</Link>}
          <span className="text-sm font-semibold">{tr(lang, "pageOf", { page: filters.page ?? 1, pages })}</span>
          {(filters.page ?? 1) < pages && <Link className="btn-ghost" href={pageLink((filters.page ?? 1) + 1)}>{tr(lang, "nextArrow")}</Link>}
        </nav>)}
    </div>);
}
