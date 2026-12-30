"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { validateEmail, loginThrottleDelayMs, safeNextPath } from "@/lib/auth-logic.mjs";

const ALERT_ERROR =
  "alert-error rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-100";
const ALERT_OK =
  "rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100";
const GENERIC_ERROR =
  "We couldn't sign you in. Check your email and password and try again. If you just registered, confirm your email first.";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [waitLeft, setWaitLeft] = useState(0);
  const nextRef = useRef("/dashboard");

  useEffect(() => {
    nextRef.current = safeNextPath(
      new URLSearchParams(window.location.search).get("next"));
  }, []);
  useEffect(() => {
    if (!waitUntil) return;
    const tick = () => setWaitLeft(Math.max(0, Math.ceil((waitUntil - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [waitUntil]);

  function fail(message = GENERIC_ERROR) {
    const nextFailures = failures + 1;
    setFailures(nextFailures);
    const delay = loginThrottleDelayMs(nextFailures);
    if (delay > 0) setWaitUntil(Date.now() + delay);
    setError(message);
  }

  /** Server rate-limit gate. 429 blocks; network hiccup fails open
   *  (Supabase Auth still applies its own limits). */
  async function guard(normalisedEmail: string): Promise<boolean> {
    try {
      const res = await fetch("/api/auth/login-guard", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalisedEmail }),
      });
      if (res.status === 429) {
        setError("Too many sign-in attempts. Please wait a few minutes and try again.");
        return false;
      }
    } catch { /* fail open */ }
    return true;
  }

  function notConfigured() {
    setError("Sign-in is not configured yet. Please try again later.");
  }

  async function google() {
    setError(""); setNotice("");
    if (!isSupabaseConfigured) return notConfigured();
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextRef.current)}` },
      });
      if (err) fail("Google sign-in could not be started. Please try again.");
    } catch { fail("Google sign-in could not be started. Please try again."); }
    finally { setBusy(false); }
  }

  async function passwordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setNotice("");
    if (waitLeft > 0) return;
    const checked = validateEmail(email);
    if (!checked.ok) { setError(checked.error); return; }
    if (!password) { setError("Enter your password"); return; }
    if (!isSupabaseConfigured) return notConfigured();
    setBusy(true);
    try {
      if (!(await guard(checked.value))) return;
      const supabase = createClient();
      const { error: err } = await supabase.auth.signInWithPassword({
        email: checked.value, password,
      });
      if (err) {
        fail(err.status === 429
          ? "Too many sign-in attempts. Please wait a few minutes and try again."
          : GENERIC_ERROR);
        return;
      }
      router.push(nextRef.current);
      router.refresh();
    } catch { fail(); }
    finally { setBusy(false); }
  }

  async function magicLink() {
    setError(""); setNotice("");
    const checked = validateEmail(email);
    if (!checked.ok) { setError(checked.error); return; }
    if (!isSupabaseConfigured) return notConfigured();
    setBusy(true);
    try {
      if (!(await guard(checked.value))) return;
      const supabase = createClient();
      await supabase.auth.signInWithOtp({
        email: checked.value,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextRef.current)}`,
        },
      });
    } catch { /* same generic notice either way: no user enumeration */ }
    finally {
      setBusy(false);
      setNotice("If an account exists for that email, a sign-in link is on its way. Check your inbox.");
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-3xl font-extrabold">Login</h1>
      <div className="card space-y-4">
        <button type="button" className="btn w-full" onClick={google} disabled={busy}>
          Continue with Google
        </button>
        <div className="flex items-center gap-3 text-sm text-muted" aria-hidden="true">
          <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
        </div>
        <form onSubmit={passwordLogin} className="space-y-3" noValidate>
          <label className="block text-sm font-semibold">Email
            <input type="email" autoComplete="email" placeholder="you@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block text-sm font-semibold">Password
            <span className="relative block">
              <input type={showPassword ? "text" : "password"}
                autoComplete="current-password" placeholder="Your password"
                className="pe-20"
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button"
                className="absolute inset-y-0 right-1 my-auto min-h-[40px] rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-100 dark:text-brand-100 dark:hover:bg-brand-800"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((s) => !s)}>
                {showPassword ? "Hide" : "Show"}
              </button>
            </span>
          </label>
          <button className="btn w-full" disabled={busy || waitLeft > 0}>
            {waitLeft > 0 ? `Wait ${waitLeft}s before trying again`
              : busy ? "Signing in…" : "Login"}
          </button>
        </form>
        <button type="button" className="btn-ghost w-full" onClick={magicLink} disabled={busy}>
          Email me a sign-in link instead
        </button>
        {error && <p role="alert" className={ALERT_ERROR}>{error}</p>}
        {notice && <p role="status" className={ALERT_OK}>{notice}</p>}
        <p className="text-center text-sm text-muted">
          New to ShadiDate?{" "}
          <Link href="/register" className="font-bold text-brand-700 underline dark:text-brand-100">
            Create an account
          </Link>
        </p>
        <p className="text-xs text-muted">
          You can browse freely. NIC verification is required before booking or listing as a vendor.
        </p>
      </div>
    </div>
  );
}
