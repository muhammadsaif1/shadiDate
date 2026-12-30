"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Sidebar from "@/components/Sidebar";
import { ThemeToggle } from "@/components/ThemeProvider";
import { LanguageToggle } from "@/components/LanguageProvider";
import { useToast } from "@/components/Toast";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { validateFullName, validatePhone, initials } from "@/lib/auth-logic.mjs";

const ALERT_ERROR =
  "alert-error rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-100";
const FIELD_ERROR = "mt-1 block text-sm font-semibold text-red-700 dark:text-red-300";

const NIC_LABEL: Record<string, string> = {
  not_started: "Not started", pending: "Under review",
  verified: "Verified", rejected: "Rejected — please re-upload",
};

/** Account settings: own profile (name/phone), NIC status, theme/language. */
export default function SettingsPage() {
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
      toast("Profile saved");
    } catch {
      setError("We couldn't save your profile. Please try again.");
    } finally { setBusy(false); }
  }

  return (
    <div className="md:flex md:items-start md:gap-6">
      <Sidebar role="user" />
      <div className="min-w-0 flex-1 space-y-6">
        <h1 className="text-3xl font-extrabold">Settings</h1>
        {state === "loading" &&
          <div className="skeleton h-64" aria-busy="true" aria-label="Loading settings" />}
        {state === "guest" && (
          <div className="card space-y-3">
            <p className="font-semibold">Login to manage your profile and settings.</p>
            <div className="flex flex-wrap gap-2">
              <Link href="/login?next=/settings" className="btn">Login</Link>
              <Link href="/register" className="btn-ghost">Create an account</Link>
            </div>
          </div>
        )}
        {state === "error" && (
          <p role="alert" className={ALERT_ERROR}>
            Settings are unavailable right now. Please try again later.
          </p>
        )}
        {state === "ready" && (
          <>
            <section className="card space-y-4" aria-label="Profile">
              <div className="flex items-center gap-4">
                <span aria-hidden="true"
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-600 text-2xl font-extrabold text-white">
                  {initials(fullName, email)}
                </span>
                <div className="min-w-0">
                  <strong className="block truncate text-lg">{fullName || "Your name"}</strong>
                  <span className="block truncate text-sm text-muted">{email}</span>
                </div>
              </div>
              <form onSubmit={save} className="space-y-3" noValidate>
                <label className="block text-sm font-semibold">Full name
                  <input type="text" autoComplete="name" value={fullName}
                    onChange={(e) => setFullName(e.target.value)} />
                  {touched && !nameCheck.ok &&
                    <span className={FIELD_ERROR}>{nameCheck.error}</span>}
                </label>
                <label className="block text-sm font-semibold">Phone (optional)
                  <input type="tel" autoComplete="tel" placeholder="03xx xxxxxxx"
                    value={phone} onChange={(e) => setPhone(e.target.value)} />
                  {touched && !phoneCheck.ok &&
                    <span className={FIELD_ERROR}>{phoneCheck.error}</span>}
                </label>
                <label className="block text-sm font-semibold">Email
                  <input type="email" value={email} readOnly disabled
                    aria-describedby="email-note" />
                  <span id="email-note" className="mt-1 block text-xs font-normal text-muted">
                    Your sign-in email cannot be changed here.
                  </span>
                </label>
                {error && <p role="alert" className={ALERT_ERROR}>{error}</p>}
                <button className="btn" disabled={busy}>
                  {busy ? "Saving…" : "Save profile"}
                </button>
              </form>
            </section>

            <section className="card space-y-3" aria-label="NIC verification">
              <h2 className="text-xl font-extrabold">NIC verification</h2>
              <p className="text-sm text-muted">
                Status: <strong className="text-body">{NIC_LABEL[nicStatus] ?? nicStatus}</strong>.
                NIC verification is required before booking or listing as a vendor.
              </p>
              <Link href="/verify-nic" className="btn-ghost">
                {nicStatus === "verified" ? "View NIC verification" : "Verify your NIC"}
              </Link>
            </section>

            <section className="card space-y-3" aria-label="Preferences">
              <h2 className="text-xl font-extrabold">Preferences</h2>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-semibold">Theme</span>
                <ThemeToggle />
                <span className="text-sm font-semibold">Language</span>
                <LanguageToggle />
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
