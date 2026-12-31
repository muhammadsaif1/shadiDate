import type { Metadata } from "next";
import Link from "next/link";
import { CITY_GUIDES } from "@/lib/guides";
import { cookies } from "next/headers";
import { LANG_COOKIE, cityName, isLang, t as tr } from "@/lib/i18n";
export const metadata: Metadata = {
  title: "Wedding guides for Sindh cities",
  description: "Original wedding planning guides for Hyderabad, Sukkur, Larkana, Nawabshah and Mirpurkhas: areas, budgets, seasons and booking tips.",
};
export default async function GuidesPage() {
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">{tr(lang, "guidesTitle")}</h1>
        <p className="mt-1 max-w-2xl text-muted">
{tr(lang, "guidesSub")}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CITY_GUIDES.map((g) => (
          <Link key={g.slug} href={`/guides/${g.slug}`} className="card block">
            <strong className="text-lg">{tr(lang, "weddingsIn", { city: cityName(lang, g.city) })}</strong>
            <p className="mt-1 line-clamp-3 text-sm text-muted">{g.intro}</p>
            <span className="mt-2 inline-block font-bold text-brand-700 dark:text-brand-100">{tr(lang, "readGuide")}</span>
          </Link>))}
      </div>
    </div>);
}
