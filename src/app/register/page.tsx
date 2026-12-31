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
import { useLang } from "@/components/LanguageProvider";
import { mapApiError } from "@/lib/i18n";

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
  const { t, lang } = useLang();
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
        setError(t("tooManyEmail"));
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
      setError(t("registerNotConfigured"));
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextRef.current)}` },
      });
      if (err) setError(t("googleSignupFailed"));
    } catch { setError(t("googleSignupFailed")); }
    finally { setBusy(false); }
  }

  async function signUp(e: React.FormEvent) {
    e.preventDefault();
    setTouched((t) => ({ ...t, submit: true }));
    setError(""); setNotice("");
    if (!formOk) return;
    if (!isSupabaseConfigured) {
      setError(t("registerNotConfigured"));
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
        setError(err.status === 429 ? t("tooManyAttempts") : t("createFailed"));
        return;
      }
      if (isDuplicateSignupUser(data.user)) {
        setError(t("duplicateAccount"));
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
      setNotice(t("codeSent", { email: emailCheck.value }));
    } catch {
      setError(t("createFailed"));
    } finally { setBusy(false); }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setNotice("");
    if (isOtpLocked(otpAttempts)) {
      setError(t("codeLocked"));
      return;
    }
    if (!isOtpCode(code)) {
      setError(t("enterCode"));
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
        setError(isOtpLocked(used) ? t("codeLocked")
          : t("codeWrongLeft", { count: otpAttemptsLeft(used) }));
        return;
      }
      await saveProfileAndGo(data.user.id);
    } catch {
      setError(t("codeWrong"));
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
        setError(err.status === 429 ? t("tooManyCodeRequests") : t("resendFailed"));
        return;
      }
      setOtpAttempts(0);
      setCode("");
      setLastSentAt(Date.now());
      setNotice(t("newCodeSent", { email: emailCheck.value }));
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
          className="absolute inset-y-0 end-1 my-auto min-h-[40px] rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-100 dark:text-brand-100 dark:hover:bg-brand-800"
          aria-label={t(show ? "hideField" : "showField", { field: label })}
          aria-pressed={show} onClick={() => setShow((s) => !s)}>
          {show ? t("hide") : t("show")}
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
        {step === "otp" ? t("confirmEmailTitle") : t("createAccountTitle")}
      </h1>
      <div className="card space-y-4">
        {step === "form" ? (
          <>
            <button type="button" className="btn w-full" onClick={google} disabled={busy}>
              {t("continueGoogle")}
            </button>
            <div className="flex items-center gap-3 text-sm text-muted" aria-hidden="true">
              <span className="h-px flex-1 bg-line" />{t("or")}<span className="h-px flex-1 bg-line" />
            </div>
            <form onSubmit={signUp} className="space-y-3" noValidate>
              <label className="block text-sm font-semibold">{t("fullName")}
                <input type="text" autoComplete="name" placeholder={t("fullNamePh")}
                  value={fullName}
                  onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                  onChange={(e) => setFullName(e.target.value)} />
                {showError("name") && !nameCheck.ok &&
                  <span className={FIELD_ERROR}>{mapApiError(lang, nameCheck.error)}</span>}
              </label>
              <label className="block text-sm font-semibold">{t("email")}
                <input type="email" autoComplete="email" placeholder={t("emailPh")} className="ltr"
                  value={email}
                  onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                  onChange={(e) => setEmail(e.target.value)} />
                {showError("email") && !emailCheck.ok &&
                  <span className={FIELD_ERROR}>{mapApiError(lang, emailCheck.error)}</span>}
              </label>
              {passwordField(t("password"), password, setPassword,
                showPassword, setShowPassword, "new-password", "password")}
              <ul className="space-y-0.5 text-sm" aria-label={t("passwordRules")}>
                {ruleRow(passwordCheck.rules.length, t("ruleLength"))}
                {ruleRow(passwordCheck.rules.upper, t("ruleUpper"))}
                {ruleRow(passwordCheck.rules.lower, t("ruleLower"))}
                {ruleRow(passwordCheck.rules.digit, t("ruleDigit"))}
              </ul>
              {passwordField(t("confirmPassword"), confirm, setConfirm,
                showConfirm, setShowConfirm, "new-password", "confirm")}
              {showError("confirm") && confirm && !confirmOk &&
                <span className={FIELD_ERROR}>{t("passwordsNoMatch")}</span>}
              <button className="btn w-full" disabled={busy}>
                {busy ? t("creatingAccount") : t("createAccount")}
              </button>
              <p className="text-xs text-muted">
{t("registerNote")}
              </p>
            </form>
          </>
        ) : (
          <form onSubmit={verifyOtp} className="space-y-3" noValidate>
            <p className="text-sm text-muted">
{t("otpIntro", { email: emailCheck.value })}
            </p>
            <label className="block text-sm font-semibold">{t("confirmationCode")}
              <input type="text" inputMode="numeric" autoComplete="one-time-code"
                placeholder="123456" maxLength={6}
                className="ltr text-center text-2xl font-extrabold tracking-[0.4em]"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={isOtpLocked(otpAttempts)} />
            </label>
            <button className="btn w-full"
              disabled={busy || isOtpLocked(otpAttempts) || !isOtpCode(code)}>
              {busy ? t("confirming") : t("confirmAccount")}
            </button>
            <button type="button" className="btn-ghost w-full"
              onClick={resend} disabled={busy || cooldownLeft > 0}>
              {cooldownLeft > 0 ? t("resendIn", { seconds: cooldownLeft }) : t("resendCode")}
            </button>
            <button type="button"
              className="w-full text-center text-sm font-semibold text-brand-700 underline dark:text-brand-100"
              onClick={() => { setStep("form"); setError(""); setNotice(""); }}>
              {t("differentEmail")}
            </button>
          </form>
        )}
        {error && <p role="alert" className={ALERT_ERROR}>{error}</p>}
        {notice && <p role="status" className={ALERT_OK}>{notice}</p>}
        <p className="text-center text-sm text-muted">
          {t("alreadyAccount")}{" "}
          <Link href="/login" className="font-bold text-brand-700 underline dark:text-brand-100">
            {t("login")}
          </Link>
        </p>
      </div>
    </div>
  );
}
