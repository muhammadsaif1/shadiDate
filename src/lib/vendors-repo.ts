/** Vendor data access: real Supabase rows only.
 *  When Supabase is unconfigured or the query fails we return an empty
 *  list with live:false — the UI shows a professional empty state
 *  ("vendors are being onboarded") instead of invented listings.
 *  Public queries NEVER select contact_phone/whatsapp (anti-bypass),
 *  and rows flagged is_demo in the database are excluded outright. */
import { isSupabaseConfigured } from "./env";
import type { Vendor } from "./types";
import type { BookingDateLockRow, PublicVendorJoinRow } from "./db-types";

const BASE_SELECT =
  "id,slug,business_name,area,description,capacity,starting_price_pkr,commission_rate,is_demo,cities(name),categories(name),vendor_packages(id,name,description,price_pkr,is_active),vendor_images(url,sort_order),availability_blocks(blocked_date),reviews(id,rating,body,created_at)";
// Phase 4 columns; if migration 0005 has not run yet the query errors and we
// retry without them, so a code-first deploy never breaks public listings.
const FEATURED_SELECT = BASE_SELECT.replace("is_demo,", "is_demo,featured_until,plan_code,");

function toVendor(v: PublicVendorJoinRow): Vendor {
  const reviews = v.reviews ?? [];
  const avg = reviews.length
    ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const images = [...(v.vendor_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  return {
    id: v.id, slug: v.slug, businessName: v.business_name,
    category: v.categories?.name ?? "", city: v.cities?.name ?? "", area: v.area ?? "",
    rating: Math.round(avg * 10) / 10, reviews: reviews.length,
    startingPricePkr: v.starting_price_pkr, capacity: v.capacity ?? undefined,
    description: v.description ?? "",
    commissionRate: Number(v.commission_rate ?? 0.1),
    featuredUntil: v.featured_until ?? null, planCode: v.plan_code ?? "free",
    gallery: images.map((i) => i.url),
    imageUrl: images[0]?.url,
    packages: (v.vendor_packages ?? []).filter((p) => p.is_active)
      .map((p) => ({ id: p.id, name: p.name, description: p.description ?? "", pricePkr: p.price_pkr })),
    reviewList: reviews.map((r) => ({ id: r.id, author: "Verified booking", rating: r.rating, body: r.body ?? "" })),
    blockedDates: (v.availability_blocks ?? []).map((b) => b.blocked_date),
    bookedDates: [], // filled below from locking bookings (dates only, no customer data)
  };
}

export async function listVendors(): Promise<{ vendors: Vendor[]; live: boolean }> {
  if (!isSupabaseConfigured) return { vendors: [], live: false };
  try {
    const { createClient } = await import("./supabase/server");
    const supabase = await createClient();
    const featured = await supabase.from("vendors")
      .select(FEATURED_SELECT).eq("status", "approved").eq("is_demo", false).limit(200);
    const result = featured.error
      ? await supabase.from("vendors").select(BASE_SELECT)
          .eq("status", "approved").eq("is_demo", false).limit(200)
      : featured;
    const { data, error } = result;
    if (error || !data) return { vendors: [], live: false };
    const vendors = (data as unknown as PublicVendorJoinRow[]).map(toVendor);
    // Locking booking dates per vendor (public-safe: vendor_id + date only)
    const { data: locks } = await supabase.from("booking_date_locks")
      .select("vendor_id,event_date").limit(1000);
    if (locks) {
      const rows = locks as unknown as BookingDateLockRow[];
      for (const v of vendors)
        v.bookedDates = rows.filter((l) => l.vendor_id === v.id).map((l) => l.event_date);
    }
    return { vendors, live: true };
  } catch { return { vendors: [], live: false }; }
}
export async function getVendorBySlug(slug: string): Promise<{ vendor: Vendor | null; live: boolean }> {
  const { vendors, live } = await listVendors();
  return { vendor: vendors.find((v) => v.slug === slug) ?? null, live };
}
