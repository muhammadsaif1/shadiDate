import Link from "next/link";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang, t as tr } from "@/lib/i18n";
export default async function NotFound() {
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";

  return (
    <div className="card mx-auto max-w-lg space-y-3 text-center">
      <h1 className="text-2xl font-extrabold">{tr(lang, "notFoundTitle")}</h1>
      <p className="text-sm text-muted">{tr(lang, "notFoundBody")}</p>
      <Link className="btn" href="/vendors">{tr(lang, "findVendors")}</Link>
    </div>
  );
}
