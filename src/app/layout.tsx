import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Noto_Nastaliq_Urdu } from "next/font/google";
import Header from "@/components/Header";
import ThemeProvider from "@/components/ThemeProvider";
import LanguageProvider from "@/components/LanguageProvider";
import ShortlistProvider from "@/components/ShortlistProvider";
import AssistantLazy from "@/components/AssistantLazy";
import IntroAnimation from "@/components/IntroAnimation";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import ToastProvider from "@/components/Toast";
import Logo from "@/components/Logo";
import { AjrakBand } from "@/components/AjrakPattern";
import { BRAND, siteUrl } from "@/lib/brand";
import { CITIES, citySlug } from "@/lib/reference";
import { LANG_COOKIE, cityName, dirFor, isLang, t } from "@/lib/i18n";

// Urdu typeface. Exposed as --font-urdu; globals.css applies it (with
// Nastaliq line-height) only when <html lang="ur">, so English pages
// never pay for it visually. display:swap = text is never invisible.
const nastaliq = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-urdu",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${BRAND.name} ${BRAND.suffix} — Wedding Vendor Calendar`, template: `%s | ${BRAND.name}` },
  description: "Date-first wedding vendor booking for Hyderabad, Sukkur, Larkana, Nawabshah and Mirpurkhas. Halls, photographers, makeup, decor, caterers — real availability, 20% token, digital contract.",
  openGraph: { title: `${BRAND.name} ${BRAND.suffix}`, description: BRAND.tagline, type: "website" },
  robots: { index: true, follow: true },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ShadiDate", statusBarStyle: "default" },
};
// Apply saved/system theme + language direction before first paint
// (no flash of wrong theme, no LTR->RTL flip after hydration).
const bootScript = `(function(){try{var q=new URLSearchParams(location.search).get('theme');var th=(q==='dark'||q==='light')?q:localStorage.getItem('sd-theme');if(th==='dark'||(!th&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark');var l=localStorage.getItem('sd-lang');if(l==='ur'||l==='en'){document.documentElement.lang=l;document.documentElement.dir=l==='ur'?'rtl':'ltr'}}catch(e){}})()`;

const footerLink = "flex min-h-[44px] items-center hover:text-brand-600 dark:hover:text-brand-100 sm:min-h-[36px]";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { headers } = await import("next/headers");
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const cookieLang = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(cookieLang) ? cookieLang : "en";
  return (
    <html lang={lang} dir={dirFor(lang)} className={nastaliq.variable} suppressHydrationWarning>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: bootScript }} /></head>
      <body>
        <ThemeProvider><LanguageProvider initialLang={lang}><ShortlistProvider><ToastProvider>
          <a href="#main" className="skip-link">{t(lang, "skipToContent")}</a>
          <Header />
          <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">{children}</main>
          <footer className="no-print border-t border-line bg-raised">
            <AjrakBand />
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <Logo />
                <p className="mt-3 max-w-sm text-sm text-muted">{t(lang, "tagline")}</p>
                <p className="mt-3 max-w-sm text-sm text-muted">{t(lang, "footerTrust")}</p>
              </div>
              <nav className="text-sm" aria-label={t(lang, "cities")}>
                <strong>{t(lang, "cities")}</strong>
                <ul className="mt-2 text-muted">{CITIES.map((c) => (
                  <li key={c}><Link className={footerLink} href={`/cities/${citySlug(c)}`}>{t(lang, "weddingVendorsIn", { city: cityName(lang, c) })}</Link></li>))}</ul>
              </nav>
              <nav className="text-sm" aria-label={t(lang, "explore")}>
                <strong>{t(lang, "explore")}</strong>
                <ul className="mt-2 text-muted">
                  <li><Link className={footerLink} href="/vendors">{t(lang, "allVendors")}</Link></li>
                  <li><Link className={footerLink} href="/guides">{t(lang, "guidesByCity")}</Link></li>
                  <li><Link className={footerLink} href="/faq">{t(lang, "faq")}</Link></li>
                  <li><Link className={footerLink} href="/for-vendors">{t(lang, "listBusiness")}</Link></li>
                </ul>
              </nav>
              <nav className="text-sm" aria-label={t(lang, "support")}>
                <strong>{t(lang, "support")}</strong>
                <ul className="mt-2 text-muted">
                  <li><Link className={footerLink} href="/help">{t(lang, "helpCentre")}</Link></li>
                  <li><Link className={footerLink} href="/privacy">{t(lang, "privacyPolicy")}</Link></li>
                  <li><Link className={footerLink} href="/terms">{t(lang, "termsOfUse")}</Link></li>
                </ul>
              </nav>
            </div>
            <div className="border-t border-line py-5">
              <p className="px-4 text-center text-xs text-muted">
                {t(lang, "madeForSindh", { year: new Date().getFullYear() })}
              </p>
            </div>
          </footer>
          <IntroAnimation />
          <AssistantLazy /><ServiceWorkerRegister />
        </ToastProvider></ShortlistProvider></LanguageProvider></ThemeProvider>
      </body>
    </html>);
}
