import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang, t as tr } from "@/lib/i18n";
export const metadata: Metadata = { title: "Offline", robots: { index: false } };
export default async function OfflinePage() {
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";

  return (
    <div className="card mx-auto max-w-lg text-center">
      <p className="text-4xl" aria-hidden="true">📴</p>
      <h1 className="mt-2 text-2xl font-extrabold">{tr(lang, "offlineTitle")}</h1>
      <p className="mt-2 text-muted">
{tr(lang, "offlineBody")}
      </p>

      <Link href="/" className="btn mt-4">{tr(lang, "tryAgain")}</Link>
    </div>);
}
