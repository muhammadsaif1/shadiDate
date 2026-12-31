"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogoMark } from "./Logo";
import { useLang } from "./LanguageProvider";
import { BRAND } from "@/lib/brand";

const SESSION_KEY = "sd-intro-seen";
const SHOW_MS = 4500;

/**
 * One-per-session brand intro (4–5s): logo fade/scale/glow, name +
 * tagline in the current language, Skip button, and a sound toggle.
 * Sound is OFF by default and never autoplays — tapping the toggle is
 * the user gesture that starts the soft vocal hum (/intro-vocal.mp3,
 * an original synthesized hum, no instruments); tapping again mutes.
 * Reduced-motion users never see it. It renders nothing on the server
 * and nothing if storage/media fail, so it can never block the page.
 */
export default function IntroAnimation() {
  const { t, lang } = useLang();
  const [phase, setPhase] = useState<"hidden" | "show" | "out">("hidden");
  const [soundOn, setSoundOn] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timers = useRef<number[]>([]);

  const finish = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    try { audioRef.current?.pause(); } catch { /* already stopped */ }
    setPhase((p) => (p === "hidden" ? p : "out"));
    window.setTimeout(() => setPhase("hidden"), 480);
  }, []);

  useEffect(() => {
    let seen = true;
    try { seen = sessionStorage.getItem(SESSION_KEY) === "1"; } catch { seen = true; }
    if (seen) return;
    try { sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* ignore */ }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPhase("show");
    timers.current.push(window.setTimeout(finish, SHOW_MS));
    return () => { timers.current.forEach((id) => window.clearTimeout(id)); };
  }, [finish]);

  function toggleSound() {
    if (soundOn) {
      try { audioRef.current?.pause(); } catch { /* ignore */ }
      setSoundOn(false);
      return;
    }
    try {
      if (!audioRef.current) {
        audioRef.current = new Audio("/intro-vocal.mp3");
        audioRef.current.volume = 0.5;
        audioRef.current.preload = "auto";
      }
      void audioRef.current.play().then(() => setSoundOn(true))
        .catch(() => setSoundOn(false));
    } catch { setSoundOn(false); }
  }

  if (phase === "hidden") return null;
  return (
    <div role="dialog" aria-label={t("introAria")} aria-modal="false"
      className={`no-print fixed inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-surface px-6 text-center ${
        phase === "out" ? "animate-intro-out" : ""}`}>
      <div className="animate-intro-logo"><LogoMark size={112} /></div>
      <p className="animate-intro-rise text-4xl font-extrabold tracking-tight text-brand-700 dark:text-brand-100"
        style={{ animationDelay: ".45s" }}>
        {BRAND.name} <span className="text-2xl font-semibold text-gold-600 dark:text-gold-400">{BRAND.suffix}</span>
      </p>
      <p className="animate-intro-rise max-w-md text-base text-muted"
        style={{ animationDelay: ".8s" }} lang={lang}>
        {t("introTagline")}
      </p>
      <div className="animate-intro-rise mt-2 flex flex-wrap justify-center gap-3"
        style={{ animationDelay: "1.1s" }}>
        <button type="button" onClick={toggleSound} aria-pressed={soundOn}
          className="btn-ghost min-h-[44px] px-4">
          {soundOn ? `🔊 ${t("introSoundOn")}` : `🔇 ${t("introSoundOff")}`}
        </button>
        <button type="button" onClick={finish} className="btn min-h-[44px] px-5">
          {t("introSkip")}
        </button>
      </div>
    </div>
  );
}
