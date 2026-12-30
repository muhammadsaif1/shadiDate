"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import {
  validatePassword, passwordsMatch, validateFullName, validateEmail,
  isOtpCode, otpCooldownRemainingMs, otpAttemptsLeft, isOtpLocked,
  isDuplicateSignupUser, safeNextPath,
} from "@/lib/auth-logic.mjs";

const ALERT_ERROR =
  "alert-error rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-100";
const ALERT_OK =
  "rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100";
const FIELD_ERROR = "mt-1 block text-sm font-semibold text-red-700 dark:text-red-300";

/**
 * Register: name/email/password → Supabase email OTP (6-digit code).
 * Supabase Auth owns the code (hashed server-side, expiry + single-use);
 * full_name goes in raw_user_meta_data so the handle_new_user trigger
 * seeds profiles, and we upsert the profile again after verification.
 */
export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState<"form" | "otp">("form");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [otpAttempts, setOtpAttempts] = useState(0);
  const [lastSentAt, setLastSentAt] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const nextRef = useRef("/dashboard");

  useEffect(() => {
    nextRef.current = safeNextPath(
      new URLSearchParams(window.location.search).get("next"));
  }, []);
  useEffect(() => {
    if (!lastSentAt) return;
    const tick = () => setCooldownLeft(
      Math.ceil(otpCooldownRemainingMs(lastSentAt) / 1000));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [lastSentAt]);

  const nameCheck = validateFullName(fullName);
  const emailCheck = validateEmail(email);
  const passwordCheck = validatePassword(password);
  const confirmOk = passwordsMatch(password, confirm);
  const formOk = nameCheck.ok && emailCheck.ok && passwordCheck.ok && confirmOk;
  const showError = (field: string) => touched[field] || touched.submit;

  async function guard(action: "signup" | "resend"): Promise<boolean> {
    try {
      const res = await fetch("/api/auth/register-guard", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailCheck.value, action }),
      });
      if (res.status === 429) {
        setError("Too many attempts for this email. Please wait a while and try again.");
        return false;
      }
    } catch { /* fail open: Supabase limits still apply */ }
    return true;
  }

  async function saveProfileAndGo(userId: string) {
    try {
      const supabase = createClient();
      await supabase.from("profiles").upsert(
        { id: userId, full_name: nameCheck.value }, { onConflict: "id" });
    } catch { /* trigger already seeded the profile; never block signup */ }
    router.push(nextRef.current);
    router.refresh();
  }

  async function google() {
    setError(""); setNotice("");
    if (!isSupabaseConfigured) {
      setError("Registration is not configured yet. Please try again later.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextRef.current)}` },
      });
      if (err) setError("Google sign-up could not be started. Please try again.");
    } catch { setError("Google sign-up could not be started. Please try again."); }
    finally { setBusy(false); }
  }

  async function signUp(e: React.FormEvent) {
    e.preventDefault();
    setTouched((t) => ({ ...t, submit: true }));
    setError(""); setNotice("");
    if (!formOk) return;
    if (!isSupabaseConfigured) {
      setError("Registration is not configured yet. Please try again later.");
      return;
    }
    setBusy(true);
    try {
      if (!(await guard("signup"))) return;
      const supabase = createClient();
      const { data, error: err } = await supabase.auth.signUp({
        email: emailCheck.value,
        password,
        options: {
          data: { full_name: nameCheck.value },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextRef.current)}`,
        },
      });
      if (err) {
        setError(err.status === 429
          ? "Too many attempts. Please wait a while and try again."
          : "We couldn't create your account. Check your details and try again.");
        return;
      }
      if (isDuplicateSignupUser(data.user)) {
        setError("An account may already exist for this email. Try logging in instead — or use the sign-in link option there.");
        return;
      }
      if (data.session && data.user) {
        // Email confirmation disabled in Supabase: already signed in.
        await saveProfileAndGo(data.user.id);
        return;
      }
      setStep("otp");
      setOtpAttempts(0);
      setCode("");
      setLastSentAt(Date.now());
      setNotice(`We sent a 6-digit code to ${emailCheck.value}. Enter it below to confirm your account.`);
    } catch {
      setError("We couldn't create your account. Check your details and try again.");
    } finally { setBusy(false); }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setNotice("");
    if (isOtpLocked(otpAttempts)) {
      setError("Too many incorrect codes. Request a new code below.");
      return;
    }
    if (!isOtpCode(code)) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase.auth.verifyOtp({
        email: emailCheck.value, token: code.trim(), type: "signup",
      });
      if (err || !data.user) {
        const used = otpAttempts + 1;
        setOtpAttempts(used);
        setError(isOtpLocked(used)
          ? "Too many incorrect codes. Request a new code below."
          : `That code is incorrect or has expired. ${otpAttemptsLeft(used)} attempt(s) left.`);
        return;
      }
      await saveProfileAndGo(data.user.id);
    } catch {
      setError("That code is incorrect or has expired. Please try again.");
    } finally { setBusy(false); }
  }

  async function resend() {
    if (cooldownLeft > 0 || busy) return;
    setError(""); setNotice("");
    setBusy(true);
    try {
      if (!(await guard("resend"))) return;
      const supabase = createClient();
      const { error: err } = await supabase.auth.resend({
        type: "signup", email: emailCheck.value,
      });
      if (err) {
        setError(err.status === 429
          ? "Too many code requests. Please wait a while and try again."
          : "We couldn't resend the code. Please try again.");
        return;
      }
      setOtpAttempts(0);
      setCode("");
      setLastSentAt(Date.now());
      setNotice(`A new 6-digit code was sent to ${emailCheck.value}.`);
    } catch {
      setError("We couldn't resend the code. Please try again.");
    } finally { setBusy(false); }
  }

  const passwordField = (
    label: string, value: string, setValue: (v: string) => void,
    show: boolean, setShow: (fn: (s: boolean) => boolean) => void,
    autoComplete: string, field: string,
  ) => (
    <label className="block text-sm font-semibold">{label}
      <span className="relative block">
        <input type={show ? "text" : "password"} autoComplete={autoComplete}
          className="pe-20" value={value}
          onBlur={() => setTouched((t) => ({ ...t, [field]: true }))}
          onChange={(e) => setValue(e.target.value)} />
        <button type="button"
          className="absolute inset-y-0 right-1 my-auto min-h-[40px] rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-100 dark:text-brand-100 dark:hover:bg-brand-800"
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={show} onClick={() => setShow((s) => !s)}>
          {show ? "Hide" : "Show"}
        </button>
      </span>
    </label>
  );

  const ruleRow = (ok: boolean, text: string) => (
    <li className={ok ? "font-semibold text-emerald-700 dark:text-emerald-300" : "text-muted"}>
      <span aria-hidden="true">{ok ? "✓ " : "• "}</span>{text}
    </li>
  );

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-3xl font-extrabold">
        {step === "otp" ? "Confirm your email" : "Create your account"}
      </h1>
      <div className="card space-y-4">
        {step === "form" ? (
          <>
            <button type="button" className="btn w-full" onClick={google} disabled={busy}>
              Continue with Google
            </button>
            <div className="flex items-center gap-3 text-sm text-muted" aria-hidden="true">
              <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
            </div>
            <form onSubmit={signUp} className="space-y-3" noValidate>
              <label className="block text-sm font-semibold">Full name
                <input type="text" autoComplete="name" placeholder="Your full name"
                  value={fullName}
                  onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                  onChange={(e) => setFullName(e.target.value)} />
                {showError("name") && !nameCheck.ok &&
                  <span className={FIELD_ERROR}>{nameCheck.error}</span>}
              </label>
              <label className="block text-sm font-semibold">Email
                <input type="email" autoComplete="email" placeholder="you@example.com"
                  value={email}
                  onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                  onChange={(e) => setEmail(e.target.value)} />
                {showError("email") && !emailCheck.ok &&
                  <span className={FIELD_ERROR}>{emailCheck.error}</span>}
              </label>
              {passwordField("Password", password, setPassword,
                showPassword, setShowPassword, "new-password", "password")}
              <ul className="space-y-0.5 text-sm" aria-label="Password rules">
                {ruleRow(passwordCheck.rules.length, "At least 10 characters")}
                {ruleRow(passwordCheck.rules.upper, "One uppercase letter")}
                {ruleRow(passwordCheck.rules.lower, "One lowercase letter")}
                {ruleRow(passwordCheck.rules.digit, "One number")}
              </ul>
              {passwordField("Confirm password", confirm, setConfirm,
                showConfirm, setShowConfirm, "new-password", "confirm")}
              {showError("confirm") && confirm && !confirmOk &&
                <span className={FIELD_ERROR}>Passwords do not match</span>}
              <button className="btn w-full" disabled={busy}>
                {busy ? "Creating account…" : "Create account"}
              </button>
              <p className="text-xs text-muted">
                We will email you a 6-digit code to confirm your account.
                NIC verification is required later, before booking or listing as a vendor.
              </p>
            </form>
          </>
        ) : (
          <form onSubmit={verifyOtp} className="space-y-3" noValidate>
            <p className="text-sm text-muted">
              Enter the 6-digit code sent to <strong className="text-body">{emailCheck.value}</strong>.
              The code expires and can be used only once.
            </p>
            <label className="block text-sm font-semibold">Confirmation code
              <input type="text" inputMode="numeric" autoComplete="one-time-code"
                placeholder="123456" maxLength={6}
                className="text-center text-2xl font-extrabold tracking-[0.4em]"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={isOtpLocked(otpAttempts)} />
            </label>
            <button className="btn w-full"
              disabled={busy || isOtpLocked(otpAttempts) || !isOtpCode(code)}>
              {busy ? "Confirming…" : "Confirm account"}
            </button>
            <button type="button" className="btn-ghost w-full"
              onClick={resend} disabled={busy || cooldownLeft > 0}>
              {cooldownLeft > 0 ? `Resend code in ${cooldownLeft}s` : "Resend code"}
            </button>
            <button type="button"
              className="w-full text-center text-sm font-semibold text-brand-700 underline dark:text-brand-100"
              onClick={() => { setStep("form"); setError(""); setNotice(""); }}>
              Use a different email
            </button>
          </form>
        )}
        {error && <p role="alert" className={ALERT_ERROR}>{error}</p>}
        {notice && <p role="status" className={ALERT_OK}>{notice}</p>}
        <p className="text-center text-sm text-muted">
          Already have an account?{" "}
          <Link href="/login" className="font-bold text-brand-700 underline dark:text-brand-100">
            Login
          </Link>
        </p>
      </div>
    </div>
  );
}
