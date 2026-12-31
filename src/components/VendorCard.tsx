"use client";
import Image from "next/image";
import Link from "next/link";
import type { Vendor } from "@/lib/types";
import MotionCard from "./MotionCard";
import { useShortlist } from "./ShortlistProvider";
import { useLang } from "./LanguageProvider";
import { categoryName, cityName } from "@/lib/i18n";
import { SindhiTopi } from "./AjrakPattern";
import { pkr } from "@/lib/format";
export { pkr };
const GRADIENTS = ["from-brand-600 to-brand-800", "from-gold-500 to-brand-600", "from-brand-700 to-gold-600", "from-brand-800 to-brand-500"];
export default function VendorCard({ vendor, date }: { vendor: Vendor; date?: string }) {
  const { toggle, has } = useShortlist(); const { t, lang } = useLang();
  const blocked = date ? vendor.blockedDates.includes(date) || vendor.bookedDates.includes(date) : false;
  const grad = GRADIENTS[vendor.slug.length % GRADIENTS.length];
  return (
    <MotionCard><article className="card flex h-full min-w-0 flex-col overflow-hidden !p-0">
      <div className={`relative h-36 shrink-0 bg-gradient-to-br ${grad}`}>
        {vendor.imageUrl
          ? <Image src={vendor.imageUrl} alt={vendor.businessName} fill sizes="(max-width:640px) 100vw, 33vw" className="object-cover" loading="lazy" />
          : <div className="flex h-full items-center justify-center px-4 text-center text-lg font-extrabold text-white/90">{categoryName(lang, vendor.category)}</div>}
        {vendor.featuredUntil && new Date(vendor.featuredUntil) > new Date() &&
          <span className="absolute bottom-3 start-3 rounded-full bg-gold-500 px-2.5 py-1 text-xs font-extrabold text-white shadow">{t("featuredBadge")}</span>}
        <button type="button" onClick={() => toggle(vendor.slug)} aria-pressed={has(vendor.slug)}
          aria-label={t(has(vendor.slug) ? "shortlistRemove" : "shortlistAdd", { name: vendor.businessName })}
          className="absolute end-2 top-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/90 text-lg font-bold text-brand-700 shadow">
          {has(vendor.slug) ? "♥" : "♡"}</button>
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-5">
        <h3 className="break-words font-bold">{vendor.businessName}</h3>
        <p className="break-words text-sm text-muted">{categoryName(lang, vendor.category)} · {vendor.area}, {cityName(lang, vendor.city)}</p>
        <p className="mt-1 text-sm">★ <span className="ltr">{vendor.rating || t("newVendor")}</span> ({t("reviewsCount", { count: vendor.reviews })}){vendor.capacity ? ` · ${t("guestsUpTo", { count: vendor.capacity })}` : ""}</p>
        <p className="mt-2 font-extrabold text-brand-700 dark:text-brand-100">{t("fromPrice", { price: pkr(vendor.startingPricePkr) })}</p>
        {date && (blocked
          ? <p className="badge-error mt-2 self-start">{t("booked")}</p>
          : <p className="badge-success mt-2 self-start">{t("available")}</p>)}
        <div className="mt-auto pt-4">
          <Link className="btn w-full" href={`/vendors/${vendor.slug}${date ? `?date=${date}` : ""}`}>{t("viewCheckDate")}</Link>
        </div>
      </div>
    </article></MotionCard>);
}

/** Professional empty state shown while real vendors are being onboarded.
 *  Used on home / vendors / city pages instead of any sample listings. */
export function VendorEmptyState({ city, category }: { city?: string; category?: string }) {
  const { t, lang } = useLang();
  const title = city && category
    ? t("emptyVendorsCategoryCityTitle", { category: categoryName(lang, category), city: cityName(lang, city) })
    : city ? t("emptyVendorsCityTitle", { city: cityName(lang, city) })
    : category ? t("emptyVendorsCategoryTitle", { category: categoryName(lang, category) })
    : t("emptyVendorsTitle");
  return (
    <div className="card flex flex-col items-center gap-2 px-5 py-10 text-center">
      <SindhiTopi className="h-20 w-auto opacity-90" />
      <p className="text-lg font-extrabold">{title}</p>
      <p className="max-w-md text-sm text-muted">{t("emptyVendorsBody")}</p>
      <div className="mt-3 flex flex-wrap justify-center gap-3">
        <Link className="btn" href="/for-vendors">{t("listBusiness")}</Link>
        <Link className="btn-ghost" href="/vendors">{t("browseAllCities")}</Link>
      </div>
    </div>);
}
