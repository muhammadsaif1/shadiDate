import type { Vendor } from "./types";
import { sortFeaturedFirst } from "./phase4-logic.mjs";
/** Pure vendor search/filter/sort/paginate (unit-tested). */
export interface VendorFilters {
  city?: string; category?: string; date?: string;
  maxBudget?: number; minGuests?: number; query?: string;
  sort?: "recommended" | "price-asc" | "price-desc" | "rating";
  page?: number; pageSize?: number;
}
export function isFreeOn(v: Vendor, date?: string): boolean {
  if (!date) return true;
  return !v.blockedDates.includes(date) && !v.bookedDates.includes(date);
}
export function filterVendors(vendors: Vendor[], f: VendorFilters): { items: Vendor[]; total: number; pages: number } {
  const q = (f.query ?? "").trim().toLowerCase();
  let list = vendors.filter((v) =>
    (!f.city || v.city === f.city) &&
    (!f.category || v.category === f.category) &&
    isFreeOn(v, f.date) &&
    (!f.maxBudget || v.startingPricePkr <= f.maxBudget) &&
    (!f.minGuests || (v.capacity ?? 0) >= f.minGuests) &&
    (!q || `${v.businessName} ${v.area} ${v.city} ${v.category}`.toLowerCase().includes(q)));
  switch (f.sort) {
    case "price-asc": list = [...list].sort((a, b) => a.startingPricePkr - b.startingPricePkr); break;
    case "price-desc": list = [...list].sort((a, b) => b.startingPricePkr - a.startingPricePkr); break;
    case "rating": list = [...list].sort((a, b) => b.rating - a.rating || b.reviews - a.reviews); break;
    default: list = sortFeaturedFirst(list) as Vendor[];
  }
  const pageSize = Math.min(Math.max(f.pageSize ?? 12, 1), 48);
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const page = Math.min(Math.max(f.page ?? 1, 1), pages);
  return { items: list.slice((page - 1) * pageSize, page * pageSize), total: list.length, pages };
}
export function parseFilters(sp: Record<string, string | undefined>): VendorFilters {
  const num = (s?: string) => { const n = Number(s); return Number.isFinite(n) && n > 0 ? n : undefined; };
  const sort = ["price-asc","price-desc","rating"].includes(sp.sort ?? "") ? (sp.sort as VendorFilters["sort"]) : "recommended";
  return { city: sp.city || undefined, category: sp.category || undefined,
    date: /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date : undefined,
    maxBudget: num(sp.budget), minGuests: num(sp.guests), query: sp.q?.slice(0, 80),
    sort, page: num(sp.page) ?? 1 };
}
