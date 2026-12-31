import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang, t as tr, type StringKey } from "@/lib/i18n";
export const metadata: Metadata = {
  title: "FAQ — token booking, NIC verification, refunds",
  description: "How ShadiDate Sindh works: date-first availability, 20% token, digital contract, NIC verification, platform deals and refund policy.",
};
const FAQ_KEYS = [1,2,3,4,5,6,7,8,9] as const;
export default async function FaqPage() {
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";
  const FAQS: [string, string][] = FAQ_KEYS.map((n) => [tr(lang, `faq${n}q` as StringKey), tr(lang, `faq${n}a` as StringKey)]);
  const { headers } = await import("next/headers");
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const jsonLd = {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: FAQS.map(([q, a]) => ({
      "@type": "Question", name: q,
      acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <script type="application/ld+json" nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div>
        <h1 className="text-3xl font-extrabold">{tr(lang, "faqTitle")}</h1>
        <p className="mt-1 text-muted">{tr(lang, "faqSub")}</p>
      </div>
      <div className="space-y-3">
        {FAQS.map(([q, a]) => (
          <details key={q} className="card group">
            <summary className="cursor-pointer font-bold">{q}</summary>
            <p className="mt-2 leading-relaxed text-muted">{a}</p>
          </details>))}
      </div>
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold">{tr(lang, "faqCta")}</p>
        <Link href="/vendors" className="btn">{tr(lang, "findVendors")}</Link>
      </div>
    </div>);
}
