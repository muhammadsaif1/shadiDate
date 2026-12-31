import { cookies } from "next/headers";
import { LANG_COOKIE, isLang, t as tr } from "@/lib/i18n";
export default async function Loading() {
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";

  return (
    <div aria-busy="true" aria-label={tr(lang, "loading")} className="space-y-4">
      <div className="skeleton h-9 w-64" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="skeleton h-32" />)}
      </div>
      <div className="skeleton h-56" />
    </div>
  );
}
