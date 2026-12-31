import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang, t as tr, type StringKey } from "@/lib/i18n";
export const metadata: Metadata = { title: "Help centre",
  description: "How to book a wedding vendor on ShadiDate: date search, NIC verification, token payment, contract, messages and disputes." };

const TOPICS: { titleKey: StringKey; bodyKey: StringKey; href: string; ctaKey: StringKey }[] = [
  { titleKey: "help1t", bodyKey: "help1b", href: "/vendors", ctaKey: "browseVendors" },
  { titleKey: "help2t", bodyKey: "help2b", href: "/verify-nic", ctaKey: "verifyNic" },
  { titleKey: "help3t", bodyKey: "help3b", href: "/dashboard", ctaKey: "help3cta" },
  { titleKey: "help4t", bodyKey: "help4b", href: "/messages", ctaKey: "help4cta" },
  { titleKey: "help5t", bodyKey: "help5b", href: "/planner", ctaKey: "help5cta" },
  { titleKey: "help6t", bodyKey: "help6b", href: "/disputes", ctaKey: "myDisputes" },
  { titleKey: "help7t", bodyKey: "help7b", href: "/for-vendors", ctaKey: "listBusiness" },
  { titleKey: "help8t", bodyKey: "help8b", href: "/vendors", ctaKey: "help8cta" },
];

export default async function HelpPage() {
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">{tr(lang, "helpTitle")}</h1>
        <p className="mt-1 text-muted">
{tr(lang, "helpSub")}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {TOPICS.map((topic) => (
          <section key={topic.titleKey} className="card flex flex-col">
            <h2 className="text-lg font-extrabold">{tr(lang, topic.titleKey)}</h2>
            <p className="mt-2 flex-1 text-sm leading-6 text-muted">{tr(lang, topic.bodyKey)}</p>
            <Link className="btn-ghost mt-4 self-start" href={topic.href}>{tr(lang, topic.ctaKey)}</Link>
          </section>))}
      </div>
      <p className="text-sm text-muted">
        {tr(lang, "helpMore1")}<Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/faq">{tr(lang, "faq")}</Link>{tr(lang, "helpMore2")}<Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/guides">{tr(lang, "helpMore3")}</Link>{tr(lang, "helpMore4")}<Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/terms">{tr(lang, "helpMore5")}</Link>{tr(lang, "helpMore6")}<Link className="font-bold text-brand-700 underline dark:text-brand-100" href="/privacy">{tr(lang, "helpMore7")}</Link>.
      </p>
    </div>);
}
