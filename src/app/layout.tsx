import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/Header";
import ThemeProvider from "@/components/ThemeProvider";
import LanguageProvider from "@/components/LanguageProvider";
import ShortlistProvider from "@/components/ShortlistProvider";
import AssistantLazy from "@/components/AssistantLazy";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import ToastProvider from "@/components/Toast";
import Logo from "@/components/Logo";
import { AjrakBand } from "@/components/AjrakPattern";
import { BRAND, siteUrl } from "@/lib/brand";
import { CITIES, citySlug } from "@/lib/reference";
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${BRAND.name} ${BRAND.suffix} — Wedding Vendor Calendar`, template: `%s | ${BRAND.name}` },
  description: "Date-first wedding vendor booking for Hyderabad, Sukkur, Larkana, Nawabshah and Mirpurkhas. Halls, photographers, makeup, decor, caterers — real availability, 20% token, digital contract.",
  openGraph: { title: `${BRAND.name} ${BRAND.suffix}`, description: BRAND.tagline, type: "website" },
  robots: { index: true, follow: true },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ShadiDate", statusBarStyle: "default" },
};
// Apply saved/system theme before first paint (no flash of wrong theme).
const themeScript = `(function(){try{var q=new URLSearchParams(location.search).get('theme');var t=(q==='dark'||q==='light')?q:localStorage.getItem('sd-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}})()`;

const footerLink = "flex min-h-[44px] items-center hover:text-brand-600 dark:hover:text-brand-100 sm:min-h-[36px]";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { headers } = await import("next/headers");
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <ThemeProvider><LanguageProvider><ShortlistProvider><ToastProvider>
          <a href="#main" className="skip-link">Skip to content</a>
          <Header />
          <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">{children}</main>
          <footer className="no-print border-t border-line bg-raised">
            <AjrakBand />
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <Logo />
                <p className="mt-3 max-w-sm text-sm text-muted">{BRAND.tagline}</p>
                <p className="mt-3 max-w-sm text-sm text-muted">
                  NIC-verified booking · 20% token locks your date · digital contract &amp;
                  reminders · vendor contact unlocked after token payment.
                </p>
              </div>
              <nav className="text-sm" aria-label="Cities">
                <strong>Cities</strong>
                <ul className="mt-2 text-muted">{CITIES.map((c) => (
                  <li key={c}><Link className={footerLink} href={`/cities/${citySlug(c)}`}>Wedding vendors in {c}</Link></li>))}</ul>
              </nav>
              <nav className="text-sm" aria-label="Explore">
                <strong>Explore</strong>
                <ul className="mt-2 text-muted">
                  <li><Link className={footerLink} href="/vendors">All vendors</Link></li>
                  <li><Link className={footerLink} href="/guides">Wedding guides by city</Link></li>
                  <li><Link className={footerLink} href="/faq">FAQ</Link></li>
                  <li><Link className={footerLink} href="/for-vendors">List your business</Link></li>
                </ul>
              </nav>
              <nav className="text-sm" aria-label="Support and legal">
                <strong>Support</strong>
                <ul className="mt-2 text-muted">
                  <li><Link className={footerLink} href="/help">Help centre</Link></li>
                  <li><Link className={footerLink} href="/privacy">Privacy policy</Link></li>
                  <li><Link className={footerLink} href="/terms">Terms of use</Link></li>
                </ul>
              </nav>
            </div>
            <div className="border-t border-line py-5">
              <p className="px-4 text-center text-xs text-muted">
                © {new Date().getFullYear()} {BRAND.name} {BRAND.suffix} · Made for Sindh — Hyderabad first
              </p>
            </div>
          </footer>
          <AssistantLazy /><ServiceWorkerRegister />
        </ToastProvider></ShortlistProvider></LanguageProvider></ThemeProvider>
      </body>
    </html>);
}
