"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Sidebar from "@/components/Sidebar";
import { ThemeToggle } from "@/components/ThemeProvider";
import { LanguageToggle } from "@/components/LanguageProvider";
import { useToast } from "@/components/Toast";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { validateFullName, validatePhone } from "@/lib/auth-logic.mjs";
import Avatar from "@/components/Avatar";
import { useLang } from "@/components/LanguageProvider";
import { mapApiError, type StringKey } from "@/lib/i18n";

const ALERT_ERROR =
  "alert-error rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-100";
const FIELD_ERROR = "mt-1 block text-sm font-semibold text-red-700 dark:text-red-300";

const NIC_LABEL_KEY: Record<string, StringKey> = {
  not_started: "nicNotStarted", pending: "nicPending",
  verified: "nicVerified", rejected: "nicRejected",
};

/** Account settings: own profile (name/phone), NIC status, theme/language. */
export default function SettingsPage() {
  const { t, lang } = useLang();
  const { toast } = useToast();
  const [state, setState] = useState<"loading" | "guest" | "ready" | "error">("loading");
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [nicStatus, setNicStatus] = useState("not_started");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) { setState("error"); return; }
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setState("guest"); return; }
      setUserId(user.id);
      setEmail(user.email ?? "");
      const [profile, nic] = await Promise.all([
        supabase.from("profiles").select("full_name,phone").eq("id", user.id).maybeSingle(),
        supabase.from("nic_verifications").select("status").eq("user_id", user.id).maybeSingle(),
      ]);
      setFullName(profile.data?.full_name
        ?? (user.user_metadata?.full_name as string | undefined) ?? "");
      setPhone(profile.data?.phone ?? "");
      setNicStatus(nic.data?.status ?? "not_started");
      setState("ready");
    } catch { setState("error"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const nameCheck = validateFullName(fullName);
  const phoneCheck = validatePhone(phone);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError("");
    if (!nameCheck.ok || !phoneCheck.ok || !userId) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.from("profiles").upsert(
        { id: userId, full_name: nameCheck.value, phone: phoneCheck.value || null },
        { onConflict: "id" });
      if (err) throw err;
      setFullName(nameCheck.value);
      toast(t("profileSaved"), "success");
    } catch {
      setError(t("profileSaveFailed"));
    } finally { setBusy(false); }
  }

  return (
    <div className="md:flex md:items-start md:gap-6">
      <Sidebar role="user" />
      <div className="min-w-0 flex-1 space-y-6">
        <h1 className="text-3xl font-extrabold">{t("settingsTitle")}</h1>
        {state === "loading" &&
          <div className="skeleton h-64" aria-busy="true" aria-label={t("loadingSettings")} />}
        {state === "guest" && (
          <div className="card space-y-3">
            <p className="font-semibold">{t("loginSettings")}</p>
            <div className="flex flex-wrap gap-2">
              <Link href="/login?next=/settings" className="btn">{t("login")}</Link>
              <Link href="/register" className="btn-ghost">{t("createAccount")}</Link>
            </div>
          </div>
        )}
        {state === "error" && (
          <p role="alert" className={ALERT_ERROR}>
{t("settingsUnavailable")}
          </p>
        )}
        {state === "ready" && (
          <>
            <section className="card space-y-4" aria-label={t("profile")}>
              <div className="flex items-center gap-4">
<Avatar name={fullName} email={email} size={64} />
                <div className="min-w-0">
                  <strong className="block truncate text-lg">{fullName || t("yourName")}</strong>
                  <span className="ltr block truncate text-start text-sm text-muted">{email}</span>
                </div>
              </div>
              <form onSubmit={save} className="space-y-3" noValidate>
                <label className="block text-sm font-semibold">{t("fullName")}
                  <input type="text" autoComplete="name" value={fullName}
                    onChange={(e) => setFullName(e.target.value)} />
                  {touched && !nameCheck.ok &&
                    <span className={FIELD_ERROR}>{mapApiError(lang, nameCheck.error)}</span>}
                </label>
                <label className="block text-sm font-semibold">{t("phoneOptional")}
                  <input type="tel" autoComplete="tel" placeholder={t("phonePh")}
                    value={phone} onChange={(e) => setPhone(e.target.value)} />
                  {touched && !phoneCheck.ok &&
                    <span className={FIELD_ERROR}>{mapApiError(lang, phoneCheck.error)}</span>}
                </label>
                <label className="block text-sm font-semibold">{t("email")}
                  <input type="email" value={email} readOnly disabled className="ltr"
                    aria-describedby="email-note" />
                  <span id="email-note" className="mt-1 block text-xs font-normal text-muted">
{t("emailNote")}
                  </span>
                </label>
                {error && <p role="alert" className={ALERT_ERROR}>{error}</p>}
                <button className="btn" disabled={busy}>
                  {busy ? t("saving") : t("saveProfile")}
                </button>
              </form>
            </section>

            <section className="card space-y-3" aria-label={t("nicVerification")}>
              <h2 className="text-xl font-extrabold">{t("nicVerification")}</h2>
              <p className="text-sm text-muted">
{t("nicStatusLine", { status: NIC_LABEL_KEY[nicStatus] ? t(NIC_LABEL_KEY[nicStatus]) : nicStatus })}
              </p>
              <Link href="/verify-nic" className="btn-ghost">
                {nicStatus === "verified" ? t("viewNic") : t("verifyYourNic")}
              </Link>
            </section>

            <section className="card space-y-3" aria-label={t("preferences")}>
              <h2 className="text-xl font-extrabold">{t("preferences")}</h2>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-semibold">{t("theme")}</span>
                <ThemeToggle />
                <span className="text-sm font-semibold">{t("language")}</span>
                <LanguageToggle />
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
