"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LANG_COOKIE, LANG_STORAGE_KEY, dirFor, isLang, t as translate,
  type Lang, type StringKey,
} from "@/lib/i18n";

export interface LanguageContextValue {
  lang: Lang;
  dir: "rtl" | "ltr";
  setLang: (lang: Lang) => void;
  toggle: () => void;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
}

const Ctx = createContext<LanguageContextValue>({
  lang: "en", dir: "ltr", setLang: () => {}, toggle: () => {},
  t: (k, vars) => translate("en", k, vars),
});
export const useLang = () => useContext(Ctx);
/** Preferred name for new code (other streams import this). */
export const useLanguage = useLang;

function applyDocumentLang(lang: Lang) {
  document.documentElement.lang = lang === "ur" ? "ur" : "en";
  document.documentElement.dir = dirFor(lang);
}

function persist(lang: Lang) {
  try { localStorage.setItem(LANG_STORAGE_KEY, lang); } catch { /* private mode */ }
  // Cookie lets server components render in the chosen language on the
  // next request / router.refresh(), so switching never needs a full
  // page reload and never touches the auth session.
  document.cookie =
    `${LANG_COOKIE}=${lang}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export default function LanguageProvider({
  children, initialLang = "en",
}: { children: React.ReactNode; initialLang?: Lang }) {
  const router = useRouter();
  const [lang, setLangState] = useState<Lang>(initialLang);
  const firstRender = useRef(true);

  // If the server had no cookie (first visit / cleared cookies) but a
  // previous visit stored a choice locally, adopt it once on mount.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(LANG_STORAGE_KEY);
      if (isLang(stored) && stored !== initialLang) {
        setLangState(stored);
        persist(stored);
        router.refresh();
      }
    } catch { /* storage unavailable: keep server language */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    applyDocumentLang(lang);
    if (firstRender.current) { firstRender.current = false; return; }
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState((prev) => {
      if (prev === next) return prev;
      persist(next);
      applyDocumentLang(next);
      // Re-render server components in the new language. This is an RSC
      // refresh, not a page reload: client state and login survive.
      router.refresh();
      return next;
    });
  }, [router]);

  const toggle = useCallback(
    () => setLang(lang === "en" ? "ur" : "en"), [lang, setLang]);

  const value = useMemo<LanguageContextValue>(() => ({
    lang, dir: dirFor(lang), setLang, toggle,
    t: (key, vars) => translate(lang, key, vars),
  }), [lang, setLang, toggle]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function LanguageToggle() {
  const { lang, toggle, t } = useLang();
  return (
    <button type="button" onClick={toggle} aria-label={t("languageToggleAria")}
      className="btn-ghost min-h-[44px] px-3 py-1.5 text-sm">
      {lang === "en" ? "اردو" : "English"}
    </button>
  );
}
