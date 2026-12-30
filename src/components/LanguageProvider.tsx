"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { STRINGS, type Lang, type StringKey } from "@/lib/i18n";
const Ctx = createContext<{ lang: Lang; t: (k: StringKey) => string; toggle: () => void }>(
  { lang: "en", t: (k) => STRINGS.en[k], toggle: () => {} });
export const useLang = () => useContext(Ctx);
export default function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => { const s = localStorage.getItem("sd-lang"); if (s === "ur" || s === "en") setLang(s); }, []);
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = lang === "ur" ? "rtl" : "ltr"; }, [lang]);
  const toggle = useCallback(() => setLang((p) => { const n = p === "en" ? "ur" : "en"; localStorage.setItem("sd-lang", n); return n; }), []);
  return <Ctx.Provider value={{ lang, t: (k) => STRINGS[lang][k], toggle }}>{children}</Ctx.Provider>;
}
export function LanguageToggle() {
  const { lang, toggle } = useLang();
  return <button type="button" onClick={toggle} aria-label="Toggle English / Urdu" className="btn-ghost min-h-[44px] px-3 py-1.5 text-sm">{lang === "en" ? "اردو" : "English"}</button>;
}
